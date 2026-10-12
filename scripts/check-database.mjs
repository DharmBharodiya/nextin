import { connectDatabase, reportDatabaseFailure } from "./database.mjs";
import { readFileSync } from "node:fs";
let client;
try {
  if (process.argv.includes("--use-ca-environment")) {
    process.env.DATABASE_SSL_CA = readFileSync(process.env.DATABASE_SSL_CA_PATH, "utf8");
  }
  client = connectDatabase({ migration: true });
  const [result] =
    await client`select exists(select 1 from pg_namespace where nspname = 'auth') as auth_schema_present, to_regclass('public.drops') is not null as drops_present, (select ssl from pg_stat_ssl where pid = pg_backend_pid()) as tls`;
  console.log({
    databaseReachable: true,
    authSchemaPresent: result.auth_schema_present,
    dropsPresent: result.drops_present,
    // pg_stat_ssl describes the pooler's backend socket, not our TLS handshake.
    clientCertificateAndHostnameVerified:
      !!client.options.ssl && client.options.ssl.rejectUnauthorized === true,
    poolerBackendTLS: result.tls,
  });
} catch (error) {
  reportDatabaseFailure(error);
} finally {
  await client?.end({ timeout: 1 });
}
