"use client";
import { useActionState, useEffect, useId, useRef } from "react";
import { resetPassword } from "@/app/(auth)/password-actions";
import { Button } from "@/components/ui/button";

export function ResetPasswordForm() {
  const id = useId();
  const [state, action, pending] = useActionState(resetPassword, {});
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const passwordError = state.fieldErrors?.password;
  const confirmationError = state.fieldErrors?.confirmPassword;
  useEffect(() => {
    if (state.fieldErrors?.password) password.current?.focus();
    else if (state.fieldErrors?.confirmPassword) confirmation.current?.focus();
  }, [state]);
  return (
    <form action={action} className="form-stack">
      <div className="field">
        <label htmlFor={`${id}-password`}>New password</label>
        <input
          ref={password}
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          disabled={pending}
          aria-invalid={!!passwordError}
          aria-describedby={
            passwordError ? `${id}-password-error` : `${id}-password-help`
          }
        />
        <p id={`${id}-password-help`} className="field-help">
          At least 8 characters.
        </p>
        {passwordError && (
          <p id={`${id}-password-error`} className="field-error">
            {passwordError}
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor={`${id}-confirmation`}>Confirm new password</label>
        <input
          ref={confirmation}
          id={`${id}-confirmation`}
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          maxLength={128}
          disabled={pending}
          aria-invalid={!!confirmationError}
          aria-describedby={
            confirmationError ? `${id}-confirmation-error` : undefined
          }
        />
        {confirmationError && (
          <p id={`${id}-confirmation-error`} className="field-error">
            {confirmationError}
          </p>
        )}
      </div>
      {state.error && (
        <p className="form-message" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Changing password…" : "Change password"}
      </Button>
    </form>
  );
}
