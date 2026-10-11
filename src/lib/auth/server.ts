import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getAuthConfig } from "./config";
import { getAppOrigin } from "@/server/config";

export async function createAuthClient({
  writable = false,
}: { writable?: boolean } = {}) {
  const { url, key } = getAuthConfig();
  // Supabase initializes sessions asynchronously and reads the current time.
  // Keep the whole client lifecycle out of Cache Components prerendering.
  await connection();
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookieOptions: {
      path: "/",
      sameSite: "lax",
      secure: getAppOrigin().startsWith("https:"),
    },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch (error) {
          // Server Components cannot write cookies; Proxy persists refreshed tokens.
          // Server Actions and Route Handlers must never silently lose session writes.
          if (writable) throw error;
        }
      },
    },
  });
}
