import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const { requestPasswordReset, resetPassword, check, configured, redirect } =
  vi.hoisted(() => ({
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    check: vi.fn(),
    configured: vi.fn(),
    redirect: vi.fn(),
  }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/auth/config", () => ({ authIsConfigured: configured }));
vi.mock("@/lib/auth/server", () => ({ createAuthClient: async () => ({}) }));
vi.mock("@/lib/auth/recovery", () => ({ checkRecoverySession: check }));
vi.mock("@/lib/auth/identity", () => ({
  getVerifiedOrganizer: async () => null,
}));
vi.mock("@/app/(auth)/actions", () => ({ authenticate: vi.fn() }));
vi.mock("@/app/(auth)/password-actions", () => ({
  requestPasswordReset,
  resetPassword,
}));
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage } from "@/components/auth/auth-page";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { ResetPassword } from "@/components/auth/reset-password";

const submit = (button: string) =>
  fireEvent.submit(screen.getByRole("button", { name: button }).closest("form")!);
beforeEach(() => {
  vi.resetAllMocks();
  configured.mockReturnValue(true);
  redirect.mockImplementation((path: string) => {
    throw new Error(`Redirect:${path}`);
  });
});

it("links to password reset from sign-in only", () => {
  const { unmount } = render(
    <AuthForm mode="signin" returnTo="/dashboard" configured />,
  );
  expect(
    screen.getByRole("link", { name: "Forgot password?" }),
  ).toHaveAttribute("href", "/forgot-password");
  unmount();
  render(<AuthForm mode="signup" returnTo="/dashboard" configured />);
  expect(screen.queryByRole("link", { name: "Forgot password?" })).toBeNull();
});
it("moves focus to the confirmation once the form is replaced", async () => {
  requestPasswordReset.mockResolvedValue({ success: "If an account exists" });
  render(<ForgotPasswordForm configured />);
  submit("Send reset link");
  const status = await screen.findByRole("status");
  expect(status).toHaveTextContent("If an account exists");
  await waitFor(() => expect(status).toHaveFocus());
  expect(screen.queryByLabelText("Email address")).toBeNull();
});
it("describes and focuses an invalid address, and announces outages", async () => {
  requestPasswordReset.mockResolvedValueOnce({
    fieldErrors: { email: "Enter a valid email address." },
  });
  render(<ForgotPasswordForm configured />);
  submit("Send reset link");
  await screen.findByText("Enter a valid email address.");
  const input = screen.getByLabelText("Email address");
  expect(input).toHaveAccessibleDescription("Enter a valid email address.");
  await waitFor(() => expect(input).toHaveFocus());
  requestPasswordReset.mockResolvedValueOnce({ error: "Please try again later." });
  submit("Send reset link");
  expect(await screen.findByRole("alert")).toHaveTextContent("try again later");
});
it("disables the form until Auth is configured", () => {
  render(<ForgotPasswordForm configured={false} />);
  expect(screen.getByLabelText("Email address")).toBeDisabled();
  expect(screen.getByRole("button")).toBeDisabled();
});
it("labels both new password fields and focuses the first problem", async () => {
  resetPassword.mockResolvedValue({
    fieldErrors: { confirmPassword: "The passwords don’t match." },
  });
  render(<ResetPasswordForm />);
  const password = screen.getByLabelText("New password");
  const confirm = screen.getByLabelText("Confirm new password");
  for (const input of [password, confirm]) {
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveAttribute("autocomplete", "new-password");
    expect(input).toHaveAttribute("maxlength", "128");
  }
  expect(password).toHaveAccessibleDescription("At least 8 characters.");
  submit("Change password");
  await screen.findByText("The passwords don’t match.");
  expect(confirm).toHaveAccessibleDescription("The passwords don’t match.");
  await waitFor(() => expect(confirm).toHaveFocus());
});
it("shows the reset form only for a proven recovery session", async () => {
  check.mockResolvedValue({ status: "valid" });
  render(await ResetPassword());
  expect(screen.getByLabelText("New password")).toBeVisible();
});
it.each([
  ["invalid", "reset-link-error"],
  ["unavailable", "reset-unavailable"],
])("turns away a session that is %s", async (status, message) => {
  check.mockResolvedValue({ status });
  await expect(ResetPassword()).rejects.toThrow(
    `Redirect:/forgot-password?message=${message}`,
  );
});
it("turns visitors away when Auth is missing or the check throws", async () => {
  configured.mockReturnValue(false);
  await expect(ResetPassword()).rejects.toThrow("reset-unavailable");
  expect(check).not.toHaveBeenCalled();
  configured.mockReturnValue(true);
  check.mockRejectedValue(new Error("lost"));
  await expect(ResetPassword()).rejects.toThrow("reset-unavailable");
});
it.each([
  ["password-updated", "status", "signed out everywhere"],
  ["password-updated-only", "alert", "couldn’t confirm"],
])("explains the %s result on sign-in", async (message, role, text) => {
  render(
    await AuthPage({
      mode: "signin",
      searchParams: Promise.resolve({ message }),
    }),
  );
  expect(screen.getByRole(role)).toHaveTextContent(text);
});
