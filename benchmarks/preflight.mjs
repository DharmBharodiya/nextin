import { readMigrationFiles } from "drizzle-orm/migrator";
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { readBenchmarkEnvironment, connectBenchmarkDatabase, reportBenchmarkFailure } from "./config.mjs";

let database;
let stage = "configuration";
try {
  const config = readBenchmarkEnvironment();
  stage = "CA validation";
  const certificate = new X509Certificate(readFileSync(config.caPath));
  if (!certificate.ca || Date.now() < Date.parse(certificate.validFrom) || Date.now() > Date.parse(certificate.validTo))
    throw new Error("CA is not currently valid");
  stage = "Auth connectivity";
  const response = await fetch(new URL("/auth/v1/settings", config.supabaseURL), {
    headers: { apikey: config.publicKey }, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) { console.error(`Auth settings HTTP status: ${response.status}`); throw new Error("Auth settings unavailable"); }
  const auth = await response.json();
  stage = "Auth email/confirmation settings";
  if (auth.external?.email !== true || auth.mailer_autoconfirm !== false) throw new Error("Email confirmation must remain enabled");
  database = connectBenchmarkDatabase(config);
  stage = "verified TLS/database metadata read";
  const metadata = await database.begin("read only", async sql => {
    const [facts] = await sql`select current_setting('server_version') as version,
      current_setting('default_transaction_isolation') as isolation,
      (select count(*)::int from auth.users) as users,
      to_regclass('public.drops') is not null as has_drops,
      to_regclass('drizzle.__drizzle_migrations') is not null as has_migrations,
      exists(select 1 from pg_extension where extname = 'pg_cron') as has_cron`;
    const drops = facts.has_drops ? (await sql`select count(*)::int as count from public.drops`)[0].count : 0;
    const applied = facts.has_migrations ? await sql`select hash, created_at from drizzle.__drizzle_migrations order by created_at` : [];
    const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
    const checksumsMatch = applied.every(row => migrations.some(file => file.hash === row.hash && file.folderMillis === Number(row.created_at)));
    if (!checksumsMatch) throw new Error("Migration mismatch");
    const cronJobs = facts.has_cron ? (await sql`select count(*)::int as count from cron.job where active`)[0].count : 0;
    return { postgresVersion: facts.version, isolation: facts.isolation, users: facts.users, drops,
      appliedMigrations: applied.length, pendingMigrations: migrations.length - applied.length,
      migrationChecksumsMatch: checksumsMatch, cronInstalled: facts.has_cron, activeCronJobs: cronJobs };
  });
  console.log(JSON.stringify({ targetFingerprint: config.fingerprint, appOrigin: config.appOrigin,
    separateFromDevelopment: true, verifiedTLS: true, validCA: true, authReachable: true,
    emailPasswordEnabled: true, emailConfirmationRequired: true, ...metadata,
    mode: "read-only; no migrations, fixtures, cron changes or load" }, null, 2));
} catch (error) { reportBenchmarkFailure(error, stage); }
finally { await database?.end({ timeout: 1 }); }
