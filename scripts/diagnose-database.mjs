import nextEnv from "@next/env";
import { resolve4, resolve6 } from "node:dns/promises";
nextEnv.loadEnvConfig(process.cwd());
try {
  const database = new URL(
    process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
  );
  const auth = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const project = auth.hostname.split(".")[0];
  const results = await Promise.allSettled([
    resolve4(database.hostname),
    resolve6(database.hostname),
  ]);
  console.log({
    connectionKind: database.hostname.endsWith("pooler.supabase.com")
      ? "pooler"
      : database.hostname.startsWith("db.")
        ? "direct"
        : "other",
    directHostnameMatchesAuthProject:
      database.hostname === `db.${project}.supabase.co`,
    ipv4Resolvable: results[0].status === "fulfilled",
    ipv6Resolvable: results[1].status === "fulfilled",
    hasPassword: !!database.password,
    containsPasswordPlaceholder: /YOUR[-_ ]PASSWORD/i.test(
      decodeURIComponent(database.password),
    ),
  });
} catch {
  console.error("Unable to inspect database URL; all values omitted.");
  process.exitCode = 1;
}
