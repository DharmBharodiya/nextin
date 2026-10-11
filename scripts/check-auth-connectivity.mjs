import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error(
    "Supabase URL or public key is missing. No values were printed.",
  );
  process.exitCode = 1;
} else {
  try {
    const response = await fetch(new URL("/auth/v1/settings", url), {
      headers: { apikey: key },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      console.error(
        `Supabase Auth connectivity failed (HTTP ${response.status}). No credentials were printed.`,
      );
      process.exitCode = 1;
    } else {
      const settings = await response.json();
      console.log(
        JSON.stringify({
          authReachable: true,
          emailPasswordEnabled: settings.external?.email === true,
          emailConfirmationRequired: settings.mailer_autoconfirm === false,
        }),
      );
    }
  } catch {
    console.error(
      "Supabase Auth connection failed. Check configuration and network access; no credentials were printed.",
    );
    process.exitCode = 1;
  }
}
