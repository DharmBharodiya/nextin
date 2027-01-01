import { readFileSync, existsSync, openSync, closeSync, createReadStream } from "node:fs";
import { join, resolve } from "node:path";
import { cpus, totalmem, platform, release } from "node:os";
import { spawn, execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { lookup } from "node:dns/promises";
import { readBenchmarkEnvironment, connectBenchmarkDatabase, reportBenchmarkFailure } from "./config.mjs";
import { readApproval, readAppState, privateDirectory, writePrivateJSON, childEnvironment, assertRunBudget, loopbackHosts } from "./control.mjs";
import { validateWorkloadFixture } from "./workloads.mjs";
import { inspectInventory, assertInventory, observeDatabase } from "./observe.mjs";
import { measuredMetrics, verifyScenarioResult } from "./results.mjs";

// Returns counters only. Unsupported/short-lived processes are explicitly unavailable.
async function resources(pids) {
  if (process.platform !== "win32" || pids.some(pid => !Number.isInteger(pid) || pid <= 0)) return null;
  try {
    const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `Get-Process -Id ${pids.join(",")} -ErrorAction SilentlyContinue | Select-Object Id,CPU,WorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress`],
    { timeout: 4000, windowsHide: true, env: childEnvironment() });
    const data = JSON.parse(stdout);
    return Array.isArray(data) ? data : [data];
  } catch { return null; }
}
async function proofHashes(path) {
  const values = new Set();
  let count = 0;
  if (!existsSync(path)) return { values, count };
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of lines) {
    const point = JSON.parse(line);
    if (point.type === "Point" && point.metric === "claim_proofs" && /^[a-f0-9]{64}$/.test(point.data?.tags?.proof_hash)) {
      values.add(point.data.tags.proof_hash);
      count++;
    }
  }
  return { values, count };
}

let database;
let generator;
let timer;
let stage = "approval";
let log;
let sample;
let activeSample;
let hardTimeout;
let registry;
let registryPath;
let record;
let evidence;
let evidencePath;
const stopGenerator = () => generator?.kill("SIGTERM");
try {
  const config = readBenchmarkEnvironment();
  const approval = readApproval(config);
  const gitOptions = { encoding: "utf8", env: childEnvironment() };
  const gitArgs = ["-c", `safe.directory=${process.cwd().replaceAll("\\", "/")}`];
  if (execFileSync("git", [...gitArgs, "status", "--porcelain"], gitOptions).trim())
    throw new Error("Commit and verify the benchmark harness before measuring");
  const harnessCommit = execFileSync("git", [...gitArgs, "rev-parse", "HEAD"], gitOptions).trim();
  const runId = process.argv[2];
  if (typeof runId !== "string" || !new RegExp(`^${approval.scope}-r[0-9]{2}$`).test(runId)) throw new Error("Invalid run ID");
  const directory = privateDirectory(approval.scope);
  registryPath = join(directory, "registry.json");
  registry = JSON.parse(readFileSync(registryPath, "utf8"));
  record = registry.drops.find(drop => drop.runId === runId);
  if (registry.targetFingerprint !== config.fingerprint || registry.scope !== approval.scope || !record || record.status !== "prepared" ||
      registry.drops.length > approval.maxRuns || !approval.scenarios.includes(record.scenario)) throw new Error("Only a prepared, unused approved run may execute");
  assertRunBudget(approval, registry.drops, record.scenario, false, record.appCommit);
  const fixturePath = join(directory, `${runId}.json`);
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  const profile = validateWorkloadFixture(fixture, record.scenario, config.fingerprint);
  if (fixture.drop.id !== record.plan.id || fixture.drop.slug !== record.plan.slug || fixture.owner.id !== record.plan.ownerId)
    throw new Error("Fixture does not match recorded launch");
  const app = readAppState(config, approval);
  if (app.status !== "running" || !Number.isInteger(app.pid) || app.pid <= 0 || app.appCommit !== fixture.appCommit || record.appCommit !== fixture.appCommit)
    throw new Error("Run requires the matching isolated production server");
  const binary = resolve(".benchmarks/tools", process.platform === "win32" ? "k6-v2.3.0-windows-amd64/k6.exe" : "k6-v2.3.0-linux-amd64/k6");
  if (!/\bv2\.3\.0\b/.test(execFileSync(binary, ["version"], { encoding: "utf8", env: childEnvironment() }))) throw new Error("Pinned k6 version required");
  stage = "read-only target/fixture canary";
  database = connectBenchmarkDatabase(config);
  const [metadata] = await database`select current_setting('default_transaction_isolation') as isolation,
    exists(select 1 from pg_extension where extname = 'pg_cron') as has_cron`;
  if (metadata.isolation !== "read committed" || (metadata.has_cron && (await database`select 1 from cron.job where active limit 1`).length))
    throw new Error("Approved isolation/Cron controls changed");
  const users = await database`select id from auth.users`;
  const drops = await database`select id from public.drops`;
  if (users.some(user => !registry.accounts.some(account => account.id === user.id)) || drops.some(drop => !registry.drops.some(value => value.plan.id === drop.id)))
    throw new Error("Foreign data detected; refusing shared-target load");
  record.status = "validating"; // A run gets one canary/attempt; never silently repeat traffic.
  writePrivateJSON(registryPath, registry);
  const canary = await fetch(new URL(`/api/drops/${fixture.drop.id}`, config.appOrigin), { redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Cookie: fixture.owner.cookies.map(cookie => `${cookie.name}=${cookie.value}`).join("; ") } });
  if (canary.status !== 200 || (await canary.json()).drop?.id !== fixture.drop.id) throw new Error("App identity/database target canary failed");
  const before = await inspectInventory(database, record.plan);
  assertInventory(before);
  const databaseBefore = await observeDatabase(database);
  const summaryPath = join(directory, `${runId}.summary.json`);
  const pointPath = join(directory, `${runId}.points.json`);
  evidencePath = join(directory, `${runId}.evidence.json`);
  evidence = { runId, scenario: record.scenario, appCommit: app.appCommit, harnessCommit, targetFingerprint: config.fingerprint,
    status: "running", startedAt: new Date().toISOString(), cron: "disabled", poolSize: 5,
    environment: { os: platform(), release: release(), node: process.version, cpuModel: cpus()[0]?.model,
      logicalCPUs: cpus().length, hostMemoryBytes: totalmem(), databaseCPU: "unavailable", databaseMemory: "unavailable" },
    before, databaseBefore, sampleIntervalMs: 2500, samples: [] };
  writePrivateJSON(evidencePath, evidence);
  record.status = "running";
  writePrivateJSON(registryPath, registry);
  const emptyConfig = join(directory, "k6-config.json");
  const hosts = loopbackHosts((await lookup("localhost")).address);
  evidence.loopbackAddress = hosts.localhost;
  writePrivateJSON(emptyConfig, { hosts }); // Match Node's verified canary address; retain Host/Origin.
  log = openSync(join(directory, `${runId}.k6.log`), "wx", 0o600);
  stage = "approved bounded workload";
  const started = performance.now();
  generator = spawn(binary, ["run", "--config", emptyConfig, "--include-system-env-vars=false", "--no-usage-report", "--new-machine-readable-summary=false",
    "--out", `json=${pointPath}`, "--env", `NEXTIN_BENCHMARK_FIXTURE=${fixturePath}`, "--env", `NEXTIN_BENCHMARK_SCENARIO=${record.scenario}`,
    "--env", `NEXTIN_BENCHMARK_APPROVED_TARGET=${config.fingerprint}`, "--env", `NEXTIN_BENCHMARK_SUMMARY=${summaryPath}`,
    "--env", `NEXTIN_BENCHMARK_STARTED_AT=${Date.now()}`, "benchmarks/nextin.k6.js"],
  { env: childEnvironment(), stdio: ["ignore", log, log], windowsHide: true });
  process.once("SIGINT", stopGenerator); process.once("SIGTERM", stopGenerator);
  let observationFailed = false;
  hardTimeout = setTimeout(() => { evidence.deadlineExceeded = true; generator.kill("SIGTERM"); }, (profile.deadlineSeconds + 30) * 1000);
  sample = () => {
    if (activeSample) return activeSample;
    activeSample = (async () => {
      let inventory;
      try {
        inventory = await inspectInventory(database, record.plan);
        assertInventory(inventory);
        const databaseSample = await observeDatabase(database);
        const processes = await resources([app.pid, generator.pid]);
        evidence.samples.push({ elapsedMs: performance.now() - started, inventory, database: databaseSample,
          appPID: app.pid, generatorPID: generator.pid, processes });
      } catch {
        observationFailed = true;
        evidence.samples.push({ elapsedMs: performance.now() - started, inventory: inventory || null, observationFailed: true });
        generator.kill("SIGTERM");
      } finally {
        try { writePrivateJSON(evidencePath, evidence); }
        catch { observationFailed = true; generator.kill("SIGTERM"); }
        activeSample = undefined;
      }
    })();
    return activeSample;
  };
  const completed = new Promise(accept => { generator.once("error", () => accept(1)); generator.once("exit", accept); });
  timer = setInterval(sample, 2500);
  await sample();
  const exitCode = await completed;
  clearInterval(timer); timer = undefined;
  clearTimeout(hardTimeout); hardTimeout = undefined;
  if (activeSample) await activeSample;
  evidence.wallDurationSeconds = (performance.now() - started) / 1000;
  evidence.exitCode = exitCode;
  evidence.observationFailed = observationFailed;
  stage = "persisted result verification";
  evidence.after = await inspectInventory(database, record.plan);
  assertInventory(evidence.after);
  evidence.databaseAfter = await observeDatabase(database);
  const summary = existsSync(summaryPath) ? JSON.parse(readFileSync(summaryPath, "utf8")).summary : null;
  evidence.metrics = measuredMetrics(summary);
  const proofs = await proofHashes(pointPath);
  evidence.distinctClaimProofHashes = proofs.values.size;
  evidence.claimProofPointSamples = proofs.count;
  evidence.persistedNewOffers = evidence.after.offers - before.offers;
  evidence.admissionsPerScenarioSecond = record.scenario === "admission" && evidence.metrics.durationSeconds > 0
    ? evidence.persistedNewOffers / evidence.metrics.durationSeconds : null;
  if (exitCode !== 0 || observationFailed || evidence.deadlineExceeded || (record.scenario === "claims" && proofs.count !== 100)) throw new Error("Workload or invariant observation failed");
  verifyScenarioResult(record.scenario, profile, before, evidence.after, evidence.metrics, proofs.values);
  evidence.status = "passed";
  record.status = "completed";
  writePrivateJSON(registryPath, registry);
  writePrivateJSON(evidencePath, evidence);
  console.log(JSON.stringify({ runId, appCommit: app.appCommit, status: "passed", metrics: evidence.metrics,
    persistedNewOffers: evidence.persistedNewOffers, admissionsPerScenarioSecond: evidence.admissionsPerScenarioSecond,
    invariantSamples: evidence.samples.length, note: "Raw evidence is private; inspect environment/limitations before publishing." }, null, 2));
} catch (error) {
  if (record && ["validating", "running"].includes(record.status)) {
    record.status = "failed"; writePrivateJSON(registryPath, registry);
  }
  if (evidence) { evidence.status = "failed"; if (evidencePath) writePrivateJSON(evidencePath, evidence); }
  reportBenchmarkFailure(error, stage);
} finally {
  if (timer) clearInterval(timer);
  if (hardTimeout) clearTimeout(hardTimeout);
  if (generator && generator.exitCode === null && generator.signalCode === null) generator.kill("SIGTERM");
  if (log !== undefined) closeSync(log);
  if (activeSample) await activeSample;
  process.removeListener("SIGINT", stopGenerator); process.removeListener("SIGTERM", stopGenerator);
  await database?.end({ timeout: 1 });
}
