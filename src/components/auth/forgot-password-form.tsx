"use client";
import { useActionState, useEffect, useId, useRef } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/app/(auth)/password-actions";
import { Button } from "@/components/ui/button";

export function ForgotPasswordForm({ configured }: { configured: boolean }) {
  const id = useId();
  const [state, action, pending] = useActionState(requestPasswordReset, {});
  const input = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLParagraphElement>(null);
  const emailError = state.fieldErrors?.email;
  // The submitted control is disabled or removed, so keyboard focus is lost.
  useEffect(() => {
    if (state.success) confirmation.current?.focus();
    else if (state.fieldErrors?.email) input.current?.focus();
  }, [state]);
  return (
    <form action={action} className="form-stack">
      {!configured && (
        <p className="form-message" role="status">
          Password reset is unavailable while Nextin is being configured. Please
          check back shortly.
        </p>
      )}
      {state.success ? (
        <p
          ref={confirmation}
          className="form-message"
          role="status"
          tabIndex={-1}
        >
          {state.success} Open the link in this browser.
        </p>
      ) : (
        <>
          <div className="field">
            <label htmlFor={`${id}-email`}>Email address</label>
            <input
              ref={input}
              id={`${id}-email`}
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              disabled={pending || !configured}
              aria-invalid={!!emailError}
              aria-describedby={emailError ? `${id}-email-error` : undefined}
            />
            {emailError && (
              <p id={`${id}-email-error`} className="field-error">
                {emailError}
              </p>
            )}
          </div>
          {state.error && (
            <p className="form-message" role="alert">
              {state.error}
            </p>
          )}
          <Button type="submit" disabled={pending || !configured}>
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </>
      )}
      <p className="auth-switch">
        <Link href="/login">Back to sign in</Link>
      </p>
    </form>
  );
}
