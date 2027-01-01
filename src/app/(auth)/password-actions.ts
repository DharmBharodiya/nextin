"use server";

import { redirect } from "next/navigation";
import { createAuthClient, createPasswordResetClient } from "@/lib/auth/server";
import {
  authErrorCode,
  checkRecoverySession,
  logResetFailure,
  mayRevealAccount,
  RESET_PASSWORD_PATH,
} from "@/lib/auth/recovery";
import {
  requestResetSchema,
  resetPasswordSchema,
  type AuthFormState,
} from "@/lib/auth/validation";
import { getAppOrigin } from "@/server/config";

const TRY_LATER = {
  error: "Password reset is temporarily unavailable. Please try again later.",
};

export async function requestPasswordReset(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const result = requestResetSchema.safeParse({ email: formData.get("email") });
  if (!result.success)
    return {
      fieldErrors: { email: result.error.flatten().fieldErrors.email?.[0] },
    };
  try {
    const callback = new URL("/auth/callback", getAppOrigin());
    callback.searchParams.set("next", RESET_PASSWORD_PATH);
    const client = await createPasswordResetClient();
    const { error } = await client.auth.resetPasswordForEmail(
      result.data.email,
      { redirectTo: callback.toString() },
    );
    if (error) {
      logResetFailure("request", authErrorCode(error));
      if (!mayRevealAccount(error)) return TRY_LATER;
    }
  } catch {
    logResetFailure("request", "unexpected_error");
    return TRY_LATER;
  }
  // Identical whether the account exists, is unknown, or could not be emailed.
  return {
    success:
      "If an account exists for that address, we’ve sent a reset link. If it doesn’t arrive in a few minutes, check your spam folder or try again later.",
  };
}

export async function resetPassword(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const result = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!result.success) {
    const errors = result.error.flatten().fieldErrors;
    return {
      fieldErrors: {
        password: errors.password?.[0],
        confirmPassword: errors.confirmPassword?.[0],
      },
    };
  }
  let destination = "/forgot-password?message=reset-link-error";
  let changed = false;
  try {
    const client = await createAuthClient({ writable: true });
    // The page checked this too, but the action can be called without it.
    const check = await checkRecoverySession(client);
    if (check.status !== "valid") logResetFailure("session", check.reason);
    if (check.status === "unavailable") return TRY_LATER;
    if (check.status === "valid") {
      const { error } = await client.auth.updateUser({
        password: result.data.password,
      });
      if (error) {
        logResetFailure("update", authErrorCode(error));
        if (error.code === "same_password")
          return {
            fieldErrors: {
              password: "Choose a password you aren’t already using.",
            },
          };
        if (error.code === "weak_password")
          return { fieldErrors: { password: "Choose a stronger password." } };
        if (error.status !== 401 && error.status !== 403) return TRY_LATER;
      } else {
        changed = true;
        const { error: signOutError } = await client.auth.signOut({
          scope: "global",
        });
        if (signOutError)
          logResetFailure("sign-out", authErrorCode(signOutError));
        destination = signOutError
          ? "/login?message=password-updated-only"
          : "/login?message=password-updated";
      }
    }
  } catch {
    logResetFailure("reset", "unexpected_error");
    if (!changed) return TRY_LATER;
    destination = "/login?message=password-updated-only";
  }
  // Framework redirects throw; keep them outside the error handler.
  redirect(destination);
}
