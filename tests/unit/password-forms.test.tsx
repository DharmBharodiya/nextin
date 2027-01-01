import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const { requestPasswordReset } = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
}));
vi.mock("@/app/(auth)/actions", () => ({ authenticate: vi.fn() }));
vi.mock("@/app/(auth)/password-actions", () => ({ requestPasswordReset }));
import { AuthForm } from "@/components/auth/auth-form";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

const submit = (button: string) =>
  fireEvent.submit(screen.getByRole("button", { name: button }).closest("form")!);
beforeEach(() => vi.resetAllMocks());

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
