import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const { createServerClient, setCookie, cookieStore } = vi.hoisted(() => {
  const setCookie = vi.fn();
  return {
    createServerClient: vi.fn(),
    setCookie,
    cookieStore: {
      getAll: vi.fn(() => [{ name: "existing", value: "fixture" }]),
      set: setCookie,
    },
  };
});
vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => undefined),
}));
import { createAuthClient } from "@/lib/auth/server";
import { refreshAuthSession } from "@/lib/auth/proxy";

beforeEach(() => {
  vi.clearAllMocks();
  setCookie.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test-project.supabase.co");
  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "sb_publishable_test-fixture-only",
  );
  vi.stubEnv("APP_URL", "http://localhost:3000");
});

it("persists PKCE/session cookies in writable server contexts", async () => {
  await createAuthClient({ writable: true });
  const options = createServerClient.mock.calls[0][2];
  expect(options.cookies.getAll()).toEqual([
    { name: "existing", value: "fixture" },
  ]);
  options.cookies.setAll(
    [
      {
        name: "code-verifier",
        value: "fixture-verifier",
        options: { path: "/" },
      },
    ],
    {},
  );
  expect(setCookie).toHaveBeenCalledWith("code-verifier", "fixture-verifier", {
    path: "/",
  });
  expect(options.cookieOptions.sameSite).toBe("lax");
  expect(options.cookieOptions.secure).toBe(false);
});

it("never hides cookie write failures in actions or callbacks", async () => {
  setCookie.mockImplementation(() => {
    throw new Error("write unavailable");
  });
  await createAuthClient({ writable: true });
  const options = createServerClient.mock.calls[0][2];
  expect(() =>
    options.cookies.setAll(
      [{ name: "session", value: "fixture", options: {} }],
      {},
    ),
  ).toThrow("write unavailable");
});

it("preserves refreshed request cookies, response cookies, and cache headers", async () => {
  const getClaims = vi.fn(async () => {
    const options = createServerClient.mock.calls[0][2];
    options.cookies.setAll(
      [
        {
          name: "refreshed-session",
          value: "fixture-token",
          options: { path: "/" },
        },
      ],
      {
        "Cache-Control":
          "private, no-cache, no-store, must-revalidate, max-age=0",
        Expires: "0",
        Pragma: "no-cache",
      },
    );
    options.cookies.setAll(
      [{ name: "second-cookie", value: "fixture", options: { path: "/" } }],
      {},
    );
  });
  createServerClient.mockReturnValue({ auth: { getClaims } });
  const request = new NextRequest("http://localhost:3000/dashboard");
  const response = await refreshAuthSession(request);
  expect(getClaims).toHaveBeenCalledOnce();
  expect(request.cookies.get("refreshed-session")?.value).toBe("fixture-token");
  expect(response.cookies.get("refreshed-session")?.value).toBe(
    "fixture-token",
  );
  expect(response.cookies.get("second-cookie")?.value).toBe("fixture");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("expires")).toBe("0");
  expect(response.headers.get("pragma")).toBe("no-cache");
});
