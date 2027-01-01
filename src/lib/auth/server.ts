import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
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

const PKCE_VERIFIER = /-code-verifier(?:\.\d+)?$/;
const PKCE_RESET_SLOT = /-(?:flow-[\w-]+|flows)-code-verifier(?:\.\d+)?$/;

// Only for requesting password reset emails. This is the one place that enables
// the SDK's experimental flow IDs, which tie each emailed link to the browser
// cookie created for it. Without them every request shares one cookie, so a
// second request refused by Supabase's cooldown would break the first link.
// tests/unit/auth-reset-sdk.test.ts fails if an SDK upgrade changes this.
export async function createPasswordResetClient() {
  const { url, key } = getAuthConfig();
  await connection();
  const cookieStore = await cookies();
  const written = new Set<string>();
  const setAll: CookieMethodsServer["setAll"] = (cookiesToSet) => {
    for (const { name, value, options } of cookiesToSet) {
      // The shared verifier cookie belongs to signup confirmation; leave it be.
      if (PKCE_VERIFIER.test(name) && !PKCE_RESET_SLOT.test(name)) continue;
      // Keep the first write. The SDK undoes it when sending fails, and that
      // difference in cookies would reveal whether the account exists.
      if (written.has(name)) continue;
      written.add(name);
      cookieStore.set(name, value, options);
    }
  };
  return createServerClient(url, key, {
    auth: { experimental: { appendPkceFlowIdToRedirects: true } },
    cookieOptions: {
      path: "/",
      sameSite: "lax",
      secure: getAppOrigin().startsWith("https:"),
    },
    cookies: { getAll: () => cookieStore.getAll(), setAll },
  });
}
