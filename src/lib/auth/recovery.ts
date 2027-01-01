import "server-only";
import type { createAuthClient } from "./server";
import { isVerifiedOrganizer } from "./identity";

export const RESET_PASSWORD_PATH = "/reset-password";
export const RECOVERY_WINDOW_SECONDS = 15 * 60;
// Tolerates small clock differences between Supabase and this server.
const CLOCK_SKEW_SECONDS = 60;

type AuthClient = Awaited<ReturnType<typeof createAuthClient>>;
type MarkerRefusal = "recovery_marker_missing" | "recovery_marker_stale";
export type RecoveryCheck =
  | { status: "valid" }
  | { status: "invalid"; reason: MarkerRefusal | "recovery_session_invalid" }
  | { status: "unavailable"; reason: string };

// Supabase signs `amr` into the access token: reset links produce "recovery",
// ordinary sign-in produces "password". Anything unrecognized is refused.
export function checkRecoveryMarker(
  amr: unknown,
  now = Date.now(),
): "fresh" | MarkerRefusal {
  if (!Array.isArray(amr)) return "recovery_marker_missing";
  const times = amr
    .filter((entry) => entry?.method === "recovery")
    .map((entry) => entry.timestamp);
  if (!times.length) return "recovery_marker_missing";
  const fresh = times.some((time) => {
    if (typeof time !== "number" || !Number.isFinite(time)) return false;
    const age = now / 1000 - time;
    return age >= -CLOCK_SKEW_SECONDS && age <= RECOVERY_WINDOW_SECONDS;
  });
  return fresh ? "fresh" : "recovery_marker_stale";
}

type AuthFailure = { code?: string; status?: number };

export function isAuthUnavailable({ status }: AuthFailure) {
  return !status || status === 429 || status >= 500;
}

// Supabase only tries to send mail when the account exists. Its email limit and
// delivery failures (500, or 504 on timeout) would therefore reveal an account.
export function mayRevealAccount(error: AuthFailure) {
  return (
    !isAuthUnavailable(error) ||
    error.code === "over_email_send_rate_limit" ||
    error.status === 500 ||
    error.status === 504
  );
}

// Codes only: messages can contain addresses or other account details.
export function authErrorCode({ code, status }: AuthFailure) {
  if (code && /^[a-z0-9_]{1,64}$/.test(code)) return code;
  return status ? `http_${status}` : "network_error";
}

export function logResetFailure(stage: string, code: string) {
  console.error(`Password reset failed: ${stage}`, { code });
}

// Proves the caller opened a valid reset link within the last 15 minutes.
export async function checkRecoverySession(
  client: AuthClient,
): Promise<RecoveryCheck> {
  const refuse = (error: AuthFailure | null): RecoveryCheck =>
    error && isAuthUnavailable(error)
      ? { status: "unavailable", reason: authErrorCode(error) }
      : { status: "invalid", reason: "recovery_session_invalid" };
  // getClaims verifies the token; getSession would trust the cookie.
  const { data, error } = await client.auth.getClaims();
  if (error || !data) return refuse(error);
  const marker = checkRecoveryMarker(data.claims.amr);
  if (marker !== "fresh") return { status: "invalid", reason: marker };
  // A signed token outlives sign-out, so confirm the session still exists.
  const { data: current, error: userError } = await client.auth.getUser();
  if (userError) return refuse(userError);
  if (
    !isVerifiedOrganizer(current.user) ||
    current.user.id !== data.claims.sub
  )
    return refuse(null);
  return { status: "valid" };
}
