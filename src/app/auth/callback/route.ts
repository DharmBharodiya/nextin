import { NextResponse, type NextRequest } from "next/server";
import { createAuthClient } from "@/lib/auth/server";
import { isVerifiedOrganizer } from "@/lib/auth/identity";
import { safeReturnPath } from "@/lib/auth/redirects";
import {
  authErrorCode,
  checkRecoverySession,
  isAuthUnavailable,
  logResetFailure,
  RESET_PASSWORD_PATH,
} from "@/lib/auth/recovery";
import { getAppOrigin } from "@/server/config";

async function finishPasswordReset(request: NextRequest, origin: string) {
  const redirectTo = (path: string) =>
    NextResponse.redirect(new URL(path, origin), {
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  const refuse = (code: string, unavailable = false) => {
    logResetFailure("callback", code);
    return redirectTo(
      `/forgot-password?message=${unavailable ? "reset-unavailable" : "reset-link-error"}`,
    );
  };
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const flowId = params.get("sb_flow_id");
  if (!code || !flowId || params.has("error") || params.has("error_code"))
    return refuse("link_rejected");
  try {
    const client = await createAuthClient({ writable: true });
    const { error } = await client.auth.exchangeCodeForSession(code, {
      flowId,
    });
    if (error) return refuse(authErrorCode(error), isAuthUnavailable(error));
    // The URL only says this is a reset; the signed session has to prove it.
    const check = await checkRecoverySession(client);
    if (check.status !== "valid") {
      await client.auth.signOut({ scope: "local" });
      return refuse(check.reason, check.status === "unavailable");
    }
  } catch {
    return refuse("unexpected_error", true);
  }
  return redirectTo(RESET_PASSWORD_PATH);
}

export async function GET(request: NextRequest) {
  const origin = getAppOrigin();
  // Exact match only. Every other destination keeps the confirmation flow below.
  if (request.nextUrl.searchParams.get("next") === RESET_PASSWORD_PATH)
    return finishPasswordReset(request, origin);
  const code = request.nextUrl.searchParams.get("code");
  const returnTo = safeReturnPath(request.nextUrl.searchParams.get("next"));
  const failureURL = new URL("/login?message=confirmation-error", origin);
  if (returnTo !== "/dashboard") failureURL.searchParams.set("next", returnTo);
  const failure = () =>
    NextResponse.redirect(
      failureURL,
      {
        headers: {
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  if (!code || request.nextUrl.searchParams.has("error")) return failure();
  const client = await createAuthClient({ writable: true });
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) return failure();
  const { data, error: identityError } = await client.auth.getUser();
  if (identityError || !isVerifiedOrganizer(data.user)) {
    await client.auth.signOut({ scope: "local" });
    return failure();
  }
  return NextResponse.redirect(
    new URL(returnTo, origin),
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
