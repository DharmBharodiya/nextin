import { beforeEach, expect, it, vi } from "vitest";
const { auth, redirect, createAuthClient } = vi.hoisted(() => {
  const auth = {
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    getUser: vi.fn(),
    signOut: vi.fn(),
  };
  return {
    auth,
    createAuthClient: vi.fn(async () => ({ auth })),
    redirect: vi.fn((path: string) => {
      throw new Error(`Redirect:${path}`);
    }),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ createAuthClient }));
vi.mock("next/navigation", () => ({ redirect }));
import { authenticate, logout } from "@/app/(auth)/actions";
import { signInSchema, signUpSchema } from "@/lib/auth/validation";

function credentials(
  email = "maker@example.test",
  password = "test-fixture-password",
) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  return data;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_URL", "http://localhost:3000");
  auth.signUp.mockResolvedValue({ error: null });
  auth.signInWithPassword.mockResolvedValue({ error: null });
  auth.signOut.mockResolvedValue({ error: null });
  auth.getUser.mockResolvedValue({
    data: {
      user: {
        id: "fixture-user",
        email: "maker@example.test",
        email_confirmed_at: "2026-10-11T00:00:00Z",
      },
    },
    error: null,
  });
});

it("validates email and signup password before contacting Auth", async () => {
  const state = await authenticate(
    "signup",
    "/dashboard",
    {},
    credentials("not-an-email", "short"),
  );
  expect(state.fieldErrors?.email).toBeTruthy();
  expect(state.fieldErrors?.password).toBeTruthy();
  expect(createAuthClient).not.toHaveBeenCalled();
  expect(
    signInSchema.safeParse({ email: "maker@example.test", password: "legacy" })
      .success,
  ).toBe(true);
  expect(
    signUpSchema.safeParse({ email: "maker@example.test", password: "legacy" })
      .success,
  ).toBe(false);
});
it("uses the default confirmation template via a canonical PKCE redirect", async () => {
  const state = await authenticate(
    "signup",
    "/dashboard/drops/new",
    {},
    credentials(),
  );
  expect(auth.signUp).toHaveBeenCalledWith(
    expect.objectContaining({
      options: {
        emailRedirectTo:
          "http://localhost:3000/auth/callback?next=%2Fdashboard%2Fdrops%2Fnew",
      },
    }),
  );
  expect(state.success).toContain("Check your email");
  expect(state).not.toHaveProperty("password");
  expect(redirect).not.toHaveBeenCalled();
});
it("verifies sign-in identity before redirecting", async () => {
  await expect(
    authenticate("signin", "//attacker.test", {}, credentials()),
  ).rejects.toThrow("Redirect:/dashboard");
  expect(auth.getUser).toHaveBeenCalledOnce();
});
it("retains the visitor destination through signup and verified sign-in", async () => {
  await authenticate("signup", "/d/first-launch/status", {}, credentials());
  expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe("http://localhost:3000/auth/callback?next=%2Fd%2Ffirst-launch%2Fstatus");
  await expect(authenticate("signin", "/d/first-launch/status", {}, credentials())).rejects.toThrow("Redirect:/d/first-launch/status");
});
it("rejects an unverified account even after a password token is issued", async () => {
  auth.getUser.mockResolvedValue({
    data: { user: { email: "maker@example.test", email_confirmed_at: null } },
    error: null,
  });
  const state = await authenticate("signin", "/dashboard", {}, credentials());
  expect(state.error).toContain("verified email");
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(redirect).not.toHaveBeenCalled();
});
it("returns useful errors without exposing Auth internals", async () => {
  auth.signInWithPassword.mockResolvedValue({
    error: { code: "email_not_confirmed", message: "private diagnostic" },
  });
  expect(
    (await authenticate("signin", "/dashboard", {}, credentials())).error,
  ).toContain("Confirm your email");
  auth.signInWithPassword.mockResolvedValue({
    error: { status: 400, message: "private diagnostic" },
  });
  expect(
    (await authenticate("signin", "/dashboard", {}, credentials())).error,
  ).not.toContain("private diagnostic");
});
it("clears the current browser session on logout and reports failures", async () => {
  await expect(logout()).rejects.toThrow(
    "Redirect:/login?message=signed-out",
  );
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  auth.signOut.mockResolvedValue({ error: { message: "failure" } });
  expect((await logout()).error).toContain("couldn’t sign you out");
});
