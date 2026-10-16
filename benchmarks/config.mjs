import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { verifiedDatabaseTLS } from "../src/server/db/tls.mjs";

export class BenchmarkConfigurationError extends Error {}
const reject = message => { throw new BenchmarkConfigurationError(message); };
const required = (environment, key) => environment[key]?.trim() || reject(`Missing ${key}.`);

function projectReference(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        url.search || url.hash || !["", "/"].includes(url.pathname)) throw new Error();
    const match = /^([a-z0-9]{16,40})\.supabase\.co$/.exec(url.hostname);
    if (!match) throw new Error();
    return match[1];
  } catch { reject("Use the canonical hosted Supabase project URL."); }
}

function databaseIdentity(value) {
  try {
    const url = new URL(value);
    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        !url.password || !url.pathname.slice(1) || url.hash ||
        (url.port && url.port !== "5432")) throw new Error();
    const username = decodeURIComponent(url.username);
    const reference = /^db\.([a-z0-9]{16,40})\.supabase\.co$/.exec(url.hostname)?.[1]
      || (url.hostname.endsWith(".pooler.supabase.com") && /^postgres\.([a-z0-9]{16,40})$/.exec(username)?.[1]);
    if (!reference) throw new Error();
    if ([...url.searchParams].some(([key, value]) =>
      (key === "sslmode" && !["require", "verify-ca", "verify-full"].includes(value)) || key === "ssl")) throw new Error();
    return { reference, identity: `${url.hostname}:5432/${url.pathname.slice(1)}/${username}` };
  } catch { reject("Use a Supabase direct/session PostgreSQL URL on port 5432 with TLS."); }
}

function keyRole(key) {
  try { return JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role; }
  catch { return undefined; }
}

// No process.env or development-value fallback. Error messages never include values.
export function validateBenchmarkEnvironment(environment, development = {}) {
  const appOrigin = required(environment, "BENCHMARK_APP_ORIGIN");
  if (appOrigin !== "http://localhost:3200") reject("Benchmark app must use http://localhost:3200.");
  const supabaseURL = required(environment, "BENCHMARK_SUPABASE_URL");
  const reference = projectReference(supabaseURL);
  const publicKey = required(environment, "BENCHMARK_SUPABASE_PUBLISHABLE_KEY");
  const adminKey = required(environment, "BENCHMARK_SUPABASE_ADMIN_KEY");
  if (!publicKey.startsWith("sb_publishable_") && keyRole(publicKey) !== "anon") reject("Benchmark public key must be publishable/anon.");
  if (!adminKey.startsWith("sb_secret_") && keyRole(adminKey) !== "service_role") reject("Benchmark admin key must be secret/service-role.");
  const databaseURL = required(environment, "BENCHMARK_DATABASE_URL");
  const database = databaseIdentity(databaseURL);
  if (database.reference !== reference) reject("Benchmark Auth and PostgreSQL must identify the same project.");
  for (const key of ["NEXT_PUBLIC_SUPABASE_URL"]) {
    if (development[key] && projectReference(development[key]) === reference) reject("Benchmark project matches the development project.");
  }
  for (const key of ["DATABASE_URL", "MIGRATION_DATABASE_URL"]) {
    if (development[key] && databaseIdentity(development[key]).reference === reference) reject("Benchmark database matches the development project.");
  }
  const caPath = required(environment, "BENCHMARK_DATABASE_SSL_CA_PATH");
  if (!/^\.certs\/[a-zA-Z0-9_-]+\.crt$/.test(caPath)) reject("Store the benchmark CA in the ignored .certs directory.");
  const fingerprint = createHash("sha256").update(`${appOrigin}|${reference}|${database.identity}`).digest("hex");
  return { appOrigin, supabaseURL: new URL(supabaseURL).origin, publicKey, adminKey, databaseURL, caPath, fingerprint };
}

export function readBenchmarkEnvironment() {
  try {
    const benchmark = parseEnv(readFileSync(".env.benchmark.local", "utf8"));
    const development = parseEnv(readFileSync(".env.local", "utf8"));
    return validateBenchmarkEnvironment(benchmark, development);
  } catch (error) {
    if (error instanceof BenchmarkConfigurationError) throw error;
    reject("Cannot read isolated benchmark/development environment files; values omitted.");
  }
}

export function connectBenchmarkDatabase(config) {
  return postgres(config.databaseURL, {
    max: 1, prepare: false, connect_timeout: 10, idle_timeout: 5,
    ssl: verifiedDatabaseTLS({ DATABASE_SSL_CA_PATH: config.caPath }),
    connection: { application_name: "nextin-benchmark", statement_timeout: 10000, lock_timeout: 5000 },
    onnotice: () => {},
  });
}

export function reportBenchmarkFailure(error, stage = "configuration") {
  console.error(error instanceof BenchmarkConfigurationError ? error.message
    : `Benchmark ${stage} failed. Credentials and raw diagnostics omitted.`);
  const allowedCodes = ["ENOENT", "ENOTFOUND", "ECONNREFUSED", "ETIMEDOUT", "28P01", "42501",
    "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "ERR_TLS_CERT_ALTNAME_INVALID", "CERT_HAS_EXPIRED"];
  const code = error?.code || error?.cause?.code;
  if (allowedCodes.includes(code)) console.error(`Diagnostic code: ${code}`);
  process.exitCode = 1;
}
