import { NextResponse, type NextRequest } from "next/server";
import { createAuthClient } from "@/lib/auth/server";
import { isVerifiedOrganizer } from "@/lib/auth/identity";
import { safeReturnPath } from "@/lib/auth/redirects";
import { getAppOrigin } from "@/server/config";

export async function GET(request: NextRequest) {
  const origin = getAppOrigin();
  const code = request.nextUrl.searchParams.get("code");
  const failure = () =>
    NextResponse.redirect(
      new URL("/login?message=confirmation-error", origin),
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
    new URL(safeReturnPath(request.nextUrl.searchParams.get("next")), origin),
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
