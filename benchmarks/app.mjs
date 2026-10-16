import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { readBenchmarkEnvironment, reportBenchmarkFailure } from "./config.mjs";
import { readApproval, appEnvironment, childEnvironment, readAppState, writePrivateJSON } from "./control.mjs";

let stage = "approval";
try {
  const command = process.argv[2];
  if (!["build", "serve"].includes(command)) throw new Error("Choose build or serve");
  const root = process.cwd();
  const config = readBenchmarkEnvironment();
  const approval = readApproval(config);
  const git = (args, cwd = root) => execFileSync("git", ["-c", `safe.directory=${cwd.replaceAll("\\", "/")}`, ...args], { cwd, encoding: "utf8" }).trim();
  const appCommit = command === "build" ? git(["rev-parse", "HEAD"]) : readAppState(config, approval).appCommit;
  const directory = resolve(".benchmarks", `app-${appCommit.slice(0, 12)}-${config.fingerprint.slice(0, 12)}`);
  if (command === "build") {
    stage = "isolated clean checkout";
    if (existsSync(".benchmarks/app-state.json") && JSON.parse(readFileSync(".benchmarks/app-state.json", "utf8")).status === "running")
      throw new Error("Stop the owned benchmark server before rebuilding");
    if (git(["status", "--porcelain"])) throw new Error("Commit and verify CI before building benchmarks");
    if (!existsSync(directory)) git(["worktree", "add", "--detach", directory, appCommit]);
  }
  if (!existsSync(directory) || git(["rev-parse", "HEAD"], directory) !== appCommit || git(["status", "--porcelain"], directory) ||
      readdirSync(directory).some(name => name.startsWith(".env") && name !== ".env.example"))
    throw new Error("Benchmark checkout must be clean, exact and free of local env files");
  const state = { appCommit, directory, targetFingerprint: config.fingerprint, scope: approval.scope, appOrigin: config.appOrigin, status: "building" };
  if (command === "build") {
    stage = "isolated dependency installation";
    execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["ci"], {
      cwd: directory, env: { ...childEnvironment(), NEXT_TELEMETRY_DISABLED: "1" }, stdio: "inherit", shell: process.platform === "win32",
    });
    stage = "isolated production build";
    execFileSync(process.execPath, [join(directory, "node_modules/next/dist/bin/next"), "build"], {
      cwd: directory, env: appEnvironment(config), stdio: "inherit",
    });
    state.status = "built";
    writePrivateJSON(".benchmarks/app-state.json", state);
    console.log(`Benchmark production build prepared at ${appCommit}. No admin key or database password passed to the build.`);
  } else {
    stage = "isolated production server";
    const previous = readAppState(config, approval);
    if (!["built", "stopped"].includes(previous.status)) throw new Error("Benchmark server must be built and not already running");
    const child = spawn(process.execPath, [join(directory, "node_modules/next/dist/bin/next"), "start", "--port", "3200", "--hostname", "localhost"], {
      cwd: directory, env: appEnvironment(config, true), stdio: "inherit",
    });
    state.status = "running"; state.pid = child.pid; state.startedAt = new Date().toISOString();
    writePrivateJSON(".benchmarks/app-state.json", state);
    const stop = () => child.kill("SIGTERM");
    process.once("SIGINT", stop); process.once("SIGTERM", stop);
    try {
      const code = await new Promise((accept, reject) => { child.once("error", reject); child.once("exit", accept); });
      process.exitCode = code ?? 1;
    } finally {
      state.status = "stopped"; delete state.pid;
      writePrivateJSON(".benchmarks/app-state.json", state);
      process.removeListener("SIGINT", stop); process.removeListener("SIGTERM", stop);
    }
  }
} catch (error) { reportBenchmarkFailure(error, stage); }
