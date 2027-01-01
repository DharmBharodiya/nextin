"use client";
import { useActionState, useId } from "react";
import Link from "next/link";
import { authenticate } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

export function AuthForm({
  mode,
  returnTo,
  configured,
}: {
  mode: "signin" | "signup";
  returnTo: string;
  configured: boolean;
}) {
  const instance = useId();
  const fieldId = (name: string) => `auth-${mode}-${instance}-${name}`;
  const [state, action, pending] = useActionState(
    authenticate.bind(null, mode, returnTo),
    {},
  );
  const signup = mode === "signup";
  return (
    <form action={action} className="form-stack">
      {!configured && (
        <p className="form-message" role="status">
          Sign-in is unavailable while Nextin is being configured. Please check
          back shortly.
        </p>
      )}
      {state.success ? (
        <>
          <p className="form-message" role="status">
            {state.success}
          </p>
          <Link
            href={`/login?next=${encodeURIComponent(returnTo)}`}
            className="text-link"
          >
            Continue to sign in
          </Link>
        </>
      ) : (
        <>
          <div className="field">
            <label htmlFor={fieldId("email")}>Email address</label>
            <input
              id={fieldId("email")}
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              disabled={pending || !configured}
              aria-invalid={!!state.fieldErrors?.email}
              aria-describedby={
                state.fieldErrors?.email ? fieldId("email-error") : undefined
              }
            />
            {state.fieldErrors?.email && (
              <p id={fieldId("email-error")} className="field-error">
                {state.fieldErrors.email}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor={fieldId("password")}>Password</label>
            <input
              id={fieldId("password")}
              name="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              required
              minLength={signup ? 8 : 1}
              maxLength={128}
              disabled={pending || !configured}
              aria-invalid={!!state.fieldErrors?.password}
              aria-describedby={
                state.fieldErrors?.password
                  ? fieldId("password-error")
                  : signup
                    ? fieldId("password-help")
                    : undefined
              }
            />
            {signup && (
              <p id={fieldId("password-help")} className="field-help">
                At least 8 characters.
              </p>
            )}
            {state.fieldErrors?.password && (
              <p id={fieldId("password-error")} className="field-error">
                {state.fieldErrors.password}
              </p>
            )}
          </div>
          {!signup && (
            <p className="auth-switch">
              <Link href="/forgot-password">Forgot password?</Link>
            </p>
          )}
          {state.error && (
            <p className="form-message" role="alert">
              {state.error}
            </p>
          )}
          <Button type="submit" disabled={pending || !configured}>
            {pending
              ? signup
                ? "Creating your account…"
                : "Signing in…"
              : signup
                ? "Create account"
                : "Sign in"}
          </Button>
          <p className="auth-switch">
            {signup ? "Already have an account?" : "New to Nextin?"}{" "}
            <Link
              href={`${signup ? "/login" : "/signup"}?next=${encodeURIComponent(returnTo)}`}
            >
              {signup ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </>
      )}
    </form>
  );
}
