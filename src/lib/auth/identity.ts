import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createAuthClient } from "./server";
import { authIsConfigured } from "./config";
import { safeReturnPath } from "./redirects";

export function isVerifiedOrganizer(user: User | null): user is User {
  return !!(
    user &&
    user.email &&
    user.email_confirmed_at &&
    !user.is_anonymous
  );
}

export const getVerifiedOrganizer = cache(async () => {
  if (!authIsConfigured()) return null;
  const client = await createAuthClient();
  // A fresh Auth lookup validates the session and current email verification.
  // Never authorize using getSession() or user-supplied identifiers.
  const { data, error } = await client.auth.getUser();
  if (error || !isVerifiedOrganizer(data.user)) return null;
  return { id: data.user.id, email: data.user.email! };
});

export async function requireOrganizer(returnTo = "/dashboard") {
  const organizer = await getVerifiedOrganizer();
  if (!organizer)
    redirect(`/login?next=${encodeURIComponent(safeReturnPath(returnTo))}`);
  return organizer;
}
