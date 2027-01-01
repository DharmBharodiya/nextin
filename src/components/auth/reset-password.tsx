import { redirect } from "next/navigation";
import { authIsConfigured } from "@/lib/auth/config";
import { checkRecoverySession } from "@/lib/auth/recovery";
import { createAuthClient } from "@/lib/auth/server";
import { PasswordShell } from "./password-shell";
import { ResetPasswordForm } from "./reset-password-form";

async function recoveryStatus() {
  if (!authIsConfigured()) return "unavailable";
  // Outside the try block: this defers prerendering by throwing.
  const client = await createAuthClient();
  try {
    return (await checkRecoverySession(client)).status;
  } catch {
    return "unavailable";
  }
}

export async function ResetPassword() {
  const status = await recoveryStatus();
  if (status !== "valid")
    redirect(
      `/forgot-password?message=${status === "invalid" ? "reset-link-error" : "reset-unavailable"}`,
    );
  return (
    <PasswordShell
      title="Choose a new password"
      intro="Changing your password signs you out on every device."
    >
      <ResetPasswordForm />
    </PasswordShell>
  );
}
