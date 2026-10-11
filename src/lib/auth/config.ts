export class AuthConfigurationError extends Error {
  constructor() {
    super("Supabase authentication is not configured correctly.");
    this.name = "AuthConfigurationError";
  }
}

export function getAuthConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new AuthConfigurationError();
  try {
    const parsed = new URL(url);
    if (
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      !["https:", "http:"].includes(parsed.protocol)
    )
      throw new Error();
    if (
      parsed.protocol === "http:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
    )
      throw new Error();
    if (!key.startsWith("sb_publishable_")) {
      const payload = JSON.parse(
        atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
      );
      if (payload.role !== "anon") throw new Error();
    }
    return { url: parsed.origin, key };
  } catch {
    throw new AuthConfigurationError();
  }
}

export function authIsConfigured() {
  try {
    getAuthConfig();
    return true;
  } catch {
    return false;
  }
}
