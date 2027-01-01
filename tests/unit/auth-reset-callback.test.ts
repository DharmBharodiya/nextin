import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const { auth, createAuthClient } = vi.hoisted(() => {
  const auth = {
    exchangeCodeForSession: vi.fn(),
    getClaims: vi.fn(),
    getUser: vi.fn(),
    signOut: vi.fn(),
  };
  return { auth, createAuthClient: vi.fn() };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ createAuthClient }));
import { GET } from "@/app/auth/callback/route";

const log = vi.spyOn(console, "error").mockImplementation(() => {});
const user = {
  id: "fixture-user",
  email: "maker@example.test",
  email_confirmed_at: "2026-10-11T00:00:00Z",
};
const signedInBy = (method: string, secondsAgo = 5) =>
  auth.getClaims.mockResolvedValue({
    data: {
      claims: {
        sub: user.id,
        amr: [{ method, timestamp: Math.floor(Date.now() / 1000) - secondsAgo }],
      },
    },
    error: null,
  });
const reset = "next=%2Freset-password&sb_flow_id=fixture-flow-id";
const open = async (query: string, host = "http://localhost:3000") => {
  const response = await GET(
    new NextRequest(`${host}/auth/callback?${query}`),
  );
  return response.headers.get("location");
};
const linkError =
  "http://localhost:3000/forgot-password?message=reset-link-error";
const unavailable =
  "http://localhost:3000/forgot-password?message=reset-unavailable";

beforeEach(() => {
  vi.resetAllMocks();
  log.mockImplementation(() => {});
  vi.stubEnv("APP_URL", "http://localhost:3000");
  createAuthClient.mockResolvedValue({ auth });
  auth.exchangeCodeForSession.mockResolvedValue({ error: null });
  auth.getUser.mockResolvedValue({ data: { user }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  signedInBy("recovery");
});

it("sends a proven reset link to the fixed page on the APP_URL origin", async () => {
  const request = new NextRequest(
    `https://untrusted-host.test/auth/callback?code=fixture-code&${reset}`,
  );
  const response = await GET(request);
  expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("fixture-code", {
    flowId: "fixture-flow-id",
  });
  expect(response.headers.get("location")).toBe(
    "http://localhost:3000/reset-password",
  );
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(log).not.toHaveBeenCalled();
});
it.each([
  "next=%2Freset-password",
  `${reset}&error=access_denied&error_code=otp_expired`,
  `code=fixture-code&${reset}&error_code=otp_expired`,
  "code=fixture-code&next=%2Freset-password",
])("refuses expired or incomplete links without an exchange: %s", async (query) => {
  expect(await open(query)).toBe(linkError);
  expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
});
it.each([
  ["used", { status: 404, code: "flow_state_not_found" }],
  ["expired", { status: 422, code: "flow_state_expired" }],
  ["different browser", { status: 400, code: "pkce_code_verifier_not_found" }],
  ["invalid", { status: 400, code: "bad_code_verifier" }],
])("explains a link that is %s", async (_case, error) => {
  auth.exchangeCodeForSession.mockResolvedValue({ error });
  expect(await open(`code=fixture-code&${reset}`)).toBe(linkError);
  expect(auth.getClaims).not.toHaveBeenCalled();
});
it.each([
  ["password", 5, "recovery_marker_missing"],
  ["otp", 5, "recovery_marker_missing"],
  ["recovery", 901, "recovery_marker_stale"],
])(
  "signs out a %s session from %i seconds ago",
  async (method, age, reason) => {
    signedInBy(method, age);
    expect(await open(`code=fixture-code&${reset}`)).toBe(linkError);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(log).toHaveBeenCalledWith("Password reset failed: callback", {
      code: reason,
    });
  },
);
it("separates outages from bad links", async () => {
  auth.exchangeCodeForSession.mockResolvedValue({ error: { status: 503 } });
  expect(await open(`code=fixture-code&${reset}`)).toBe(unavailable);
  auth.exchangeCodeForSession.mockRejectedValue(new Error("fixture-code"));
  expect(await open(`code=fixture-code&${reset}`)).toBe(unavailable);
  expect(JSON.stringify(log.mock.calls)).not.toContain("fixture-code");
});
it.each([
  "/reset-password/",
  "/reset-password?x=1",
  "//reset-password",
  "https://attacker.test/reset-password",
  "/forgot-password",
])("allows no other reset destination: %s", async (next) => {
  expect(
    await open(`code=fixture-code&next=${encodeURIComponent(next)}`),
  ).toBe("http://localhost:3000/dashboard");
});
it("keeps signup confirmation free of recovery checks", async () => {
  expect(await open("code=fixture-code&next=%2Fdashboard")).toBe(
    "http://localhost:3000/dashboard",
  );
  expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("fixture-code");
  expect(auth.getClaims).not.toHaveBeenCalled();
});
