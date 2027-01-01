import { beforeEach, describe, expect, it, vi } from "vitest";
const { auth, createPasswordResetClient } = vi.hoisted(() => {
  const auth = { resetPasswordForEmail: vi.fn() };
  return { auth, createPasswordResetClient: vi.fn(async () => ({ auth })) };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ createPasswordResetClient }));
import { requestPasswordReset } from "@/app/(auth)/password-actions";

const log = vi.spyOn(console, "error").mockImplementation(() => {});
const email = "maker@example.test";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_URL", "http://localhost:3000");
  auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
});

describe("requesting a reset link", () => {
  const request = (address = email) =>
    requestPasswordReset({}, form({ email: address }));
  const neutral = {
    success:
      "If an account exists for that address, we’ve sent a reset link. If it doesn’t arrive in a few minutes, check your spam folder or try again later.",
  };
  it("validates the address before contacting Auth", async () => {
    expect((await request("not-an-email")).fieldErrors?.email).toBeTruthy();
    expect(createPasswordResetClient).not.toHaveBeenCalled();
  });
  it("returns through the existing callback on the APP_URL origin", async () => {
    vi.stubEnv("APP_URL", "https://nextin.example.test");
    expect(await request(" Maker@Example.test ")).toEqual(neutral);
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith(email, {
      redirectTo:
        "https://nextin.example.test/auth/callback?next=%2Freset-password",
    });
    expect(log).not.toHaveBeenCalled();
  });
  it.each([
    [{ status: 429, code: "over_email_send_rate_limit" }],
    [{ status: 400, code: "email_address_not_authorized" }],
    [{ status: 400, code: "user_not_found" }],
    [{ status: 500 }],
    [{ status: 504 }],
  ])("hides failures that would reveal an account: %j", async (error) => {
    auth.resetPasswordForEmail.mockResolvedValue({
      error: { ...error, message: `failed for ${email}` },
    });
    expect(await request()).toEqual(neutral);
  });
  it.each([
    [{ status: 429, code: "over_request_rate_limit" }],
    [{ status: 429 }],
    [{ status: 0 }],
    [{ status: 503 }],
  ])("says to try later for general limits and outages: %j", async (error) => {
    auth.resetPasswordForEmail.mockResolvedValue({ error });
    const state = await request();
    expect(state.error).toContain("try again later");
    expect(state.success).toBeUndefined();
  });
  it("says to try later when configuration is missing", async () => {
    vi.stubEnv("APP_URL", "");
    expect((await request()).error).toContain("try again later");
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
  it("logs only the error code", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({
      error: {
        status: 429,
        code: "over_email_send_rate_limit",
        message: `token abc for ${email}`,
      },
    });
    await request();
    auth.resetPasswordForEmail.mockRejectedValue(new Error(`lost ${email}`));
    await request();
    expect(log.mock.calls).toEqual([
      ["Password reset failed: request", { code: "over_email_send_rate_limit" }],
      ["Password reset failed: request", { code: "unexpected_error" }],
    ]);
  });
});
