import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { profiles } from "./workloads.mjs";
import { BenchmarkConfigurationError } from "./config.mjs";

const reject = message => { throw new BenchmarkConfigurationError(message); };
export function validateApproval(approval, targetFingerprint, now = Date.now()) {
  if (approval?.version !== 1 || approval.approved !== true || approval.targetFingerprint !== targetFingerprint ||
      !/^[a-f0-9]{64}$/.test(targetFingerprint) || approval.appOrigin !== "http://localhost:3200" ||
      !/^nextin-bench-[a-z0-9-]{8,40}$/.test(approval.scope) || approval.cron !== "disabled" ||
      approval.allowMigrations !== true || approval.allowAuthFixtures !== true || approval.allowCleanup !== true || !/^[a-f0-9]{64}$/.test(approval.migrationDigest) ||
      typeof approval.confirmation !== "string" || !approval.confirmation.trim())
    reject("Explicit isolated target, migration, fixture and cleanup approval is required.");
  if (!Number.isFinite(Date.parse(approval.expiresAt)) || Date.parse(approval.expiresAt) <= now || Date.parse(approval.expiresAt) > now + 7 * 86400000 ||
      !Number.isInteger(approval.maxAccounts) || approval.maxAccounts < 4 || approval.maxAccounts > 1001 ||
      ![undefined, 0, 1].includes(approval.extraSmokeAttempts) ||
      !Number.isInteger(approval.maxRuns) || approval.maxRuns < 1 || approval.maxRuns > 13 + (approval.extraSmokeAttempts || 0) ||
      !Number.isInteger(approval.maxAuthRequests) || approval.maxAuthRequests < 1 || approval.maxAuthRequests > 8008 ||
      !Array.isArray(approval.scenarios) || approval.scenarios.length === 0 ||
      approval.scenarios.some(name => !Object.hasOwn(profiles, name)))
    reject("Approval must have an unexpired, bounded account/run/auth-request/scenario budget.");
  return approval;
}
export function migrationDigest() {
  return createHash("sha256").update(JSON.stringify(readMigrationFiles({ migrationsFolder: "./drizzle" })
    .map(file => [file.folderMillis, file.hash]))).digest("hex");
}
export function assertRunBudget(approval, records, scenario, creating = false) {
  if (!approval.scenarios.includes(scenario) || !Array.isArray(records) ||
      records.some(record => !approval.scenarios.includes(record.scenario)) ||
      records.length + Number(creating) > approval.maxRuns ||
      records.filter(record => record.scenario === scenario).length + Number(creating) > (scenario === "smoke" ? 1 + (approval.extraSmokeAttempts || 0) : 2))
    reject("Approved total or per-scenario run budget exhausted. Failed/cleaned attempts still count.");
}
export function loopbackHosts(address) {
  if (!["127.0.0.1", "::1"].includes(address)) reject("Benchmark hostname must resolve to loopback.");
  return { localhost: address };
}

// Count actual HTTP attempts, including requests initiated internally by the SDK.
export function budgetedAuthFetch(takeRequest, fetcher = fetch) {
  return async (...args) => {
    takeRequest();
    return fetcher(...args);
  };
}

export function readApproval(config) {
  let approval;
  try { approval = JSON.parse(readFileSync(".benchmarks/approval.json", "utf8")); }
  catch { reject("No readable .benchmarks/approval.json; wait for explicit target/workload approval."); }
  return validateApproval(approval, config.fingerprint);
}
export function privateDirectory(scope) {
  if (!/^nextin-bench-[a-z0-9-]{8,40}$/.test(scope)) reject("Invalid benchmark scope.");
  const directory = resolve(".benchmarks", scope);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return directory;
}
export function writePrivateJSON(path, data) {
  writeFileSync(`${path}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}
export function ownedAuthFixture(user, account, scope) {
  return user?.id === account.id && user.email === account.email && user.app_metadata?.nextin_benchmark_scope === scope;
}

// Deliberate allowlist: never inherit developer credentials, elevated keys, Node TLS
// overrides, HTTP debug settings or arbitrary k6 overrides into child processes.
/** @param {Record<string, string | undefined>} environment */
export function childEnvironment(environment = process.env) {
  return Object.fromEntries(["PATH", "Path", "SystemRoot", "WINDIR", "ComSpec", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "HOME", "LANG"]
    .filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
}

/** @param {Record<string, string | undefined>} environment */
export function appEnvironment(config, includeDatabase = false, environment = process.env) {
  return { ...childEnvironment(environment), NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
    APP_URL: config.appOrigin, NEXT_PUBLIC_SUPABASE_URL: config.supabaseURL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: config.publicKey,
    ...(includeDatabase ? { DATABASE_URL: config.databaseURL, DATABASE_SSL_CA_PATH: resolve(config.caPath) } : {}) };
}

export function readAppState(config, approval) {
  let state;
  try { state = JSON.parse(readFileSync(".benchmarks/app-state.json", "utf8")); }
  catch { reject("Build and start the separately configured benchmark app first."); }
  if (state.targetFingerprint !== config.fingerprint || state.scope !== approval.scope || !/^[a-f0-9]{40}$/.test(state.appCommit) ||
      state.directory !== resolve(".benchmarks", `app-${state.appCommit.slice(0, 12)}-${config.fingerprint.slice(0, 12)}`))
    reject("Benchmark app build does not match the approved target and scope.");
  return state;
}
