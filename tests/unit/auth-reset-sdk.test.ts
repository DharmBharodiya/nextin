// @vitest-environment node
// Uses the real Supabase SDK against a fake network. These tests are meant to
// fail if an upgrade changes the experimental flow-ID behaviour we rely on.
import { beforeEach, expect, it, vi } from "vitest";
const { jar, set } = vi.hoisted(() => {
  const jar = new Map<string, string>();
  return {
    jar,
    set: vi.fn((name: string, value: string, options?: { maxAge?: number }) => {
      if (options?.maxAge === 0) jar.delete(name);
      else jar.set(name, value);
    }),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set,
  }),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
import { createAuthClient, createPasswordResetClient } from "@/lib/auth/server";

const shared = "sb-test-project-auth-token-code-verifier";
const slot = (flowId: string) =>
  `sb-test-project-auth-token-flow-${flowId}-code-verifier`;
const redirectTo =
  "http://localhost:3000/auth/callback?next=%2Freset-password";
const calls: { url: URL; body: Record<string, string> }[] = [];
let respond: () => Response;

beforeEach(() => {
  jar.clear();
  set.mockClear();
  calls.length = 0;
  respond = () => Response.json({});
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test-project.supabase.co");
  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "sb_publishable_test-fixture-only",
  );
  vi.stubEnv("APP_URL", "http://localhost:3000");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url: new URL(url), body: JSON.parse(String(init.body)) });
    return respond();
  });
});

async function requestReset() {
  const client = await createPasswordResetClient();
  const { error } = await client.auth.resetPasswordForEmail(
    "maker@example.test",
    { redirectTo },
  );
  const sent = new URL(calls.at(-1)!.url.searchParams.get("redirect_to")!);
  return { error, sent, flowId: sent.searchParams.get("sb_flow_id")! };
}
const cooldown = () =>
  Response.json(
    { code: 429, error_code: "over_email_send_rate_limit", msg: "wait" },
    { status: 429 },
  );
const challenge = async (verifier: string) =>
  Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");

it("ties each reset link to its own verifier cookie", async () => {
  const { sent, flowId, error } = await requestReset();
  expect(error).toBeNull();
  expect(flowId).toMatch(/^[\w-]{8,64}$/);
  expect(sent.searchParams.get("next")).toBe("/reset-password");
  expect(sent.origin + sent.pathname).toBe(
    "http://localhost:3000/auth/callback",
  );
  expect(jar.has(slot(flowId))).toBe(true);
});

it("keeps the first link working after a refused second request", async () => {
  const first = await requestReset();
  const expected = calls[0].body.code_challenge;
  respond = cooldown;
  const second = await requestReset();
  expect(second.error?.code).toBe("over_email_send_rate_limit");
  expect(second.flowId).not.toBe(first.flowId);

  respond = () => Response.json({ error_code: "fixture" }, { status: 400 });
  const client = await createAuthClient({ writable: true });
  await client.auth.exchangeCodeForSession("fixture-code", {
    flowId: first.flowId,
  });
  expect(await challenge(calls.at(-1)!.body.code_verifier)).toBe(expected);
});

it("refuses to exchange a link whose cookie is not in this browser", async () => {
  const { flowId } = await requestReset();
  jar.clear();
  const sent = calls.length;
  const client = await createAuthClient({ writable: true });
  const { error } = await client.auth.exchangeCodeForSession("fixture-code", {
    flowId,
  });
  expect(error?.code).toBe("pkce_code_verifier_not_found");
  expect(calls).toHaveLength(sent);
});

it("writes the same cookies whether or not sending was refused", async () => {
  const shape = () =>
    set.mock.calls.map(([name, , options]) => [
      name.replace(/flow-[0-9a-f]{32}/, "flow-id"),
      options,
    ]);
  await requestReset();
  const accepted = shape();
  expect(accepted).toHaveLength(2);
  jar.clear();
  set.mockClear();
  respond = cooldown;
  await requestReset();
  expect(shape()).toEqual(accepted);
});

it("leaves signup confirmation links and their cookie untouched", async () => {
  const client = await createAuthClient({ writable: true });
  await client.auth.signUp({
    email: "maker@example.test",
    password: "test-fixture-password",
    options: {
      emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fdashboard",
    },
  });
  expect(calls[0].url.searchParams.get("redirect_to")).toBe(
    "http://localhost:3000/auth/callback?next=%2Fdashboard",
  );
  const verifier = jar.get(shared);
  expect(verifier).toBeTruthy();
  await requestReset();
  respond = cooldown;
  await requestReset();
  expect(jar.get(shared)).toBe(verifier);
});
