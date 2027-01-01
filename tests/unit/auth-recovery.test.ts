import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ createAuthClient: vi.fn() }));
import {
  authErrorCode,
  checkRecoveryMarker,
  checkRecoverySession,
  isAuthUnavailable,
  mayRevealAccount,
  RECOVERY_WINDOW_SECONDS,
} from "@/lib/auth/recovery";
import { resetPasswordSchema, signUpSchema } from "@/lib/auth/validation";

const now = Date.parse("2027-01-01T12:00:00Z");
const seconds = now / 1000;
const user = {
  id: "fixture-user",
  email: "maker@example.test",
  email_confirmed_at: "2026-10-11T00:00:00Z",
};
const invalid = { status: "invalid", reason: "recovery_session_invalid" };
const getClaims = vi.fn();
const getUser = vi.fn();
const client = { auth: { getClaims, getUser } } as unknown as Parameters<
  typeof checkRecoverySession
>[0];
const claims = (amr: unknown) => ({
  data: { claims: { sub: user.id, amr } },
  error: null,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now, toFake: ["Date"] });
  getClaims.mockResolvedValue(
    claims([{ method: "recovery", timestamp: seconds - 30 }]),
  );
  getUser.mockResolvedValue({ data: { user }, error: null });
});
afterEach(() => vi.useRealTimers());

describe("recovery marker", () => {
  it("accepts only a recovery entry inside the 15-minute window", () => {
    const at = (timestamp: unknown) =>
      checkRecoveryMarker([{ method: "recovery", timestamp }], now);
    expect(RECOVERY_WINDOW_SECONDS).toBe(900);
    expect(at(seconds)).toBe("fresh");
    expect(at(seconds - 900)).toBe("fresh");
    expect(at(seconds - 901)).toBe("recovery_marker_stale");
    expect(at(seconds + 61)).toBe("recovery_marker_stale");
  });
  it.each([
    [undefined],
    [null],
    ["recovery"],
    [{}],
    [[]],
    [[null]],
    [["recovery"]],
    [[{ method: "password", timestamp: seconds }]],
    [[{ method: "otp", timestamp: seconds }]],
    [[{ method: "magiclink", timestamp: seconds }]],
    [[{ method: "unknown", timestamp: seconds }]],
  ])("refuses a missing or unknown marker: %j", (amr) => {
    expect(checkRecoveryMarker(amr, now)).toBe("recovery_marker_missing");
  });
  it.each([undefined, null, String(seconds), NaN, Infinity])(
    "refuses an unusable timestamp: %s",
    (timestamp) => {
      expect(
        checkRecoveryMarker([{ method: "recovery", timestamp }], now),
      ).toBe("recovery_marker_stale");
    },
  );
});

describe("recovery session", () => {
  it("accepts a fresh, verified and still active recovery session", async () => {
    expect(await checkRecoverySession(client)).toEqual({ status: "valid" });
    expect(getUser).toHaveBeenCalledOnce();
  });
  it("refuses an ordinary signed-in session", async () => {
    getClaims.mockResolvedValue(
      claims([{ method: "password", timestamp: seconds }]),
    );
    expect(await checkRecoverySession(client)).toEqual({
      status: "invalid",
      reason: "recovery_marker_missing",
    });
  });
  it.each([null, { status: 400, code: "invalid_jwt" }])(
    "refuses a missing session or a bad signature",
    async (error) => {
      getClaims.mockResolvedValue({ data: null, error });
      expect(await checkRecoverySession(client)).toEqual(invalid);
    },
  );
  it.each([
    [null, { status: 403, code: "session_not_found" }],
    [{ ...user, id: "someone-else" }, null],
    [{ ...user, email_confirmed_at: null }, null],
  ])(
    "refuses a revoked session, another user, or an unconfirmed user",
    async (current, error) => {
      getUser.mockResolvedValue({ data: { user: current }, error });
      expect(await checkRecoverySession(client)).toEqual(invalid);
    },
  );
  it("never treats an outage as proof", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 503 } });
    expect(await checkRecoverySession(client)).toEqual({
      status: "unavailable",
      reason: "http_503",
    });
  });
});

it("reduces errors to a code and never to a message", () => {
  const code = (fields: object) =>
    authErrorCode({ message: "maker@example.test", ...fields } as never);
  expect(code({ code: "weak_password", status: 422 })).toBe("weak_password");
  expect(code({ code: "maker@example.test", status: 500 })).toBe("http_500");
  expect(code({ status: 0 })).toBe("network_error");
});
it.each([
  [{ status: 0 }, true, false],
  [{ status: 503 }, true, false],
  [{ status: 429, code: "over_request_rate_limit" }, true, false],
  [{ status: 429, code: "over_email_send_rate_limit" }, true, true],
  [{ status: 500 }, true, true],
  [{ status: 504 }, true, true],
  [{ status: 400, code: "email_address_not_authorized" }, false, true],
])("classifies %j", (error, unavailable, revealing) => {
  expect(isAuthUnavailable(error)).toBe(unavailable);
  expect(mayRevealAccount(error)).toBe(revealing);
});
it("uses the signup password rules and requires matching passwords", () => {
  const reset = (password: string, confirmPassword = password) =>
    resetPasswordSchema.safeParse({ password, confirmPassword });
  for (const length of [7, 8, 128, 129]) {
    const password = "x".repeat(length);
    expect(reset(password).success).toBe(
      signUpSchema.safeParse({ email: user.email, password }).success,
    );
  }
  expect(
    reset("long-enough-1", "long-enough-2").error?.flatten().fieldErrors,
  ).toEqual({ confirmPassword: ["The passwords don’t match."] });
});
