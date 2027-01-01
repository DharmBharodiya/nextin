import { beforeEach, describe, expect, it, vi } from "vitest";
const { auth, createAuthClient, createPasswordResetClient, redirect } =
  vi.hoisted(() => {
    const auth = {
      resetPasswordForEmail: vi.fn(),
      getClaims: vi.fn(),
      getUser: vi.fn(),
      updateUser: vi.fn(),
      signOut: vi.fn(),
    };
    return {
      auth,
      createAuthClient: vi.fn(async () => ({ auth })),
      createPasswordResetClient: vi.fn(async () => ({ auth })),
      redirect: vi.fn((path: string) => {
        throw new Error(`Redirect:${path}`);
      }),
    };
  });
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({
  createAuthClient,
  createPasswordResetClient,
}));
vi.mock("next/navigation", () => ({ redirect }));
import { requestPasswordReset, resetPassword } from "@/app/(auth)/password-actions";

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

describe("choosing a new password", () => {
  const password = "fixture-new-password";
  const reset = (value = password, confirmPassword = value) =>
    resetPassword({}, form({ password: value, confirmPassword }));
  const signedInBy = (method: string, secondsAgo = 5) =>
    auth.getClaims.mockResolvedValue({
      data: {
        claims: {
          sub: "fixture-user",
          amr: [
            { method, timestamp: Math.floor(Date.now() / 1000) - secondsAgo },
          ],
        },
      },
      error: null,
    });
  beforeEach(() => {
    signedInBy("recovery");
    auth.getUser.mockResolvedValue({
      data: {
        user: {
          id: "fixture-user",
          email,
          email_confirmed_at: "2026-10-11T00:00:00Z",
        },
      },
      error: null,
    });
    auth.updateUser.mockResolvedValue({ error: null });
    auth.signOut.mockResolvedValue({ error: null });
  });

  it("changes the password, then signs out everywhere", async () => {
    await expect(reset()).rejects.toThrow(
      "Redirect:/login?message=password-updated",
    );
    expect(auth.updateUser).toHaveBeenCalledWith({ password });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(auth.updateUser.mock.invocationCallOrder[0]).toBeLessThan(
      auth.signOut.mock.invocationCallOrder[0],
    );
    expect(log).not.toHaveBeenCalled();
  });
  it("applies the signup rules and requires a matching password", async () => {
    expect((await reset("short")).fieldErrors?.password).toContain("8");
    expect(
      (await reset(password, "something-else")).fieldErrors?.confirmPassword,
    ).toContain("match");
    expect(createAuthClient).not.toHaveBeenCalled();
  });
  it.each([
    ["password", 5],
    ["otp", 5],
    ["unknown", 5],
    ["recovery", 901],
  ])("refuses a %s session from %i seconds ago", async (method, age) => {
    signedInBy(method, age);
    await expect(reset()).rejects.toThrow(
      "Redirect:/forgot-password?message=reset-link-error",
    );
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it("refuses a session that was already signed out", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 403, code: "session_not_found" },
    });
    await expect(reset()).rejects.toThrow("reset-link-error");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it("changes nothing when the session can’t be checked", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 503 },
    });
    expect((await reset()).error).toContain("try again later");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it.each([
    [{ status: 422, code: "same_password" }, "aren’t already using"],
    [{ status: 422, code: "weak_password" }, "stronger"],
  ])("explains a rejected password: %j", async (error, text) => {
    auth.updateUser.mockResolvedValue({ error });
    expect((await reset()).fieldErrors?.password).toContain(text);
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  it("handles outages and sessions that end during the update", async () => {
    auth.updateUser.mockResolvedValue({ error: { status: 503 } });
    expect((await reset()).error).toContain("try again later");
    auth.updateUser.mockRejectedValue(new Error(password));
    expect((await reset()).error).toContain("try again later");
    auth.updateUser.mockResolvedValue({
      error: { status: 403, code: "session_not_found" },
    });
    await expect(reset()).rejects.toThrow("reset-link-error");
    expect(JSON.stringify(log.mock.calls)).not.toContain(password);
  });
  it("is honest when other devices may still be signed in", async () => {
    auth.signOut.mockResolvedValue({ error: { status: 500 } });
    await expect(reset()).rejects.toThrow("password-updated-only");
    auth.signOut.mockRejectedValue(new Error("lost"));
    await expect(reset()).rejects.toThrow("password-updated-only");
  });
});
