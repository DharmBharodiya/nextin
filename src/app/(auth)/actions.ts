"use server";

import { redirect } from "next/navigation";
import { createAuthClient } from "@/lib/auth/server";
import { safeReturnPath } from "@/lib/auth/redirects";
import { isVerifiedOrganizer } from "@/lib/auth/identity";
import {
  signInSchema,
  signUpSchema,
  type AuthFormState,
} from "@/lib/auth/validation";
import { getAppOrigin } from "@/server/config";

export async function authenticate(
  mode: "signin" | "signup",
  returnTo: string,
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const schema = mode === "signup" ? signUpSchema : signInSchema;
  const result = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!result.success) {
    const errors = result.error.flatten().fieldErrors;
    return {
      fieldErrors: { email: errors.email?.[0], password: errors.password?.[0] },
    };
  }
  let destination: string | null = null;
  try {
    const client = await createAuthClient({ writable: true });
    if (mode === "signup") {
      const callback = new URL("/auth/callback", getAppOrigin());
      callback.searchParams.set("next", safeReturnPath(returnTo));
      const { error } = await client.auth.signUp({
        ...result.data,
        options: { emailRedirectTo: callback.toString() },
      });
      if (error)
        return {
          error:
            error.code === "over_email_send_rate_limit" || error.status === 429
              ? "Too many attempts. Wait a moment before trying again."
              : "We couldn’t create the account. Try again or sign in if you already have one.",
        };
      // Do not expose whether an email is already registered. Confirmation remains required.
      return {
        success:
          "Check your email for a confirmation link. Open it in this browser to finish signing in. If you already have an account, you can sign in.",
      };
    }
    const { error } = await client.auth.signInWithPassword(result.data);
    if (error)
      return {
        error:
          error.code === "email_not_confirmed"
            ? "Confirm your email before signing in. Check your inbox for the verification link."
            : error.status === 429
              ? "Too many attempts. Wait a moment before trying again."
              : "The email or password wasn’t recognized. Please try again.",
      };
    const { data, error: identityError } = await client.auth.getUser();
    if (identityError || !isVerifiedOrganizer(data.user)) {
      await client.auth.signOut({ scope: "local" });
      return {
        error:
          "A verified email is required. Confirm your email before signing in.",
      };
    }
    destination = safeReturnPath(returnTo);
  } catch {
    return {
      error: "Sign-in is temporarily unavailable. Please try again shortly.",
    };
  }
  // Framework redirects throw; keep them outside the error handler.
  redirect(destination!);
}

export async function logout(): Promise<AuthFormState> {
  try {
    const client = await createAuthClient({ writable: true });
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) return { error: "We couldn’t sign you out. Please try again." };
  } catch {
    return { error: "We couldn’t sign you out. Please try again." };
  }
  redirect("/login?message=signed-out");
}
