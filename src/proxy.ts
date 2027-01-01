import type { NextRequest } from "next/server";
import { refreshAuthSession } from "@/lib/auth/proxy";

export async function proxy(request: NextRequest) {
  return refreshAuthSession(request);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/auth/:path*",
    "/api/drops/:path*",
    "/d/:slug/status",
    "/api/queue/:slug",
    "/api/offers/:path*",
  ],
};
