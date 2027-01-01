import { randomUUID, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { readBenchmarkEnvironment, connectBenchmarkDatabase, reportBenchmarkFailure } from "./config.mjs";
import { readApproval, privateDirectory, writePrivateJSON, ownedAuthFixture, migrationDigest, readAppState, assertRunBudget, budgetedAuthFetch, assertMigrationHistory } from "./control.mjs";
import { workload, validateWorkloadFixture, validateVerifiedActors } from "./workloads.mjs";
import { seedBenchmarkDrop, removeBenchmarkDrop } from "./fixtures.mjs";
import { inspectInventory, assertInventory } from "./observe.mjs";

let database;
let stage = "approval";
try {
  const [command, scenario] = process.argv.slice(2);
  if (!["migrate", "provision", "fixture", "cleanup", "cleanup-drops"].includes(command)) throw new Error("Unknown setup command");
  const config = readBenchmarkEnvironment();
  const approval = readApproval(config);
  if (migrationDigest() !== approval.migrationDigest) throw new Error("Reviewed migration sources changed");
  if (command === "fixture" && !approval.scenarios.includes(scenario)) throw new Error("Unapproved scenario");
  const directory = privateDirectory(approval.scope);
  const registryPath = join(directory, "registry.json");
  const registry = existsSync(registryPath) ? JSON.parse(readFileSync(registryPath, "utf8"))
    : { version: 1, scope: approval.scope, targetFingerprint: config.fingerprint, accounts: [], drops: [], authRequests: 0 };
  if (registry.scope !== approval.scope || registry.targetFingerprint !== config.fingerprint || registry.accounts.length > approval.maxAccounts || registry.drops.length > approval.maxRuns)
    throw new Error("Registry does not match approved scope/budget");
  const save = () => writePrivateJSON(registryPath, registry);
  const authFetch = budgetedAuthFetch(() => {
    const cleanupReserve = command === "cleanup" ? 0 : registry.accounts.length * 2;
    if (registry.authRequests >= approval.maxAuthRequests - cleanupReserve)
      throw new Error("Auth setup request budget exhausted; scoped cleanup remains reserved");
    registry.authRequests++;
    save();
  });
  stage = "verified database scope check";
  database = connectBenchmarkDatabase(config);
  const [settings] = await database`select current_setting('default_transaction_isolation') as isolation,
    exists(select 1 from pg_extension where extname = 'pg_cron') as has_cron,
    to_regclass('public.drops') is not null as has_drops`;
  if (settings.isolation !== "read committed") throw new Error("READ COMMITTED required");
  if (settings.has_cron && (await database`select 1 from cron.job where active limit 1`).length) throw new Error("Cron must stay disabled for this approved baseline");
  const users = await database`select id from auth.users`;
  if (users.some(user => !registry.accounts.some(account => account.id === user.id))) throw new Error("Unrelated Auth data detected; refusing setup/cleanup");
  if (settings.has_drops) {
    const drops = await database`select id from public.drops`;
    if (drops.some(drop => !registry.drops.some(record => record.plan.id === drop.id))) throw new Error("Unrelated launches detected; refusing setup/cleanup");
  }

  if (command === "migrate") {
    stage = "reviewed migration application";
    const files = readMigrationFiles({ migrationsFolder: "./drizzle" });
    const [metadata] = await database`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`;
    const applied = metadata.exists ? await database`select hash, created_at from drizzle.__drizzle_migrations` : [];
    assertMigrationHistory(files, applied, approval.migrationCount);
    await migrate(drizzle(database), { migrationsFolder: "./drizzle" });
    console.log(`${files.length} reviewed migrations applied/verified on the approved isolated target. No Cron job installed.`);
  } else if (command === "provision") {
    stage = "scoped confirmed Auth fixture provisioning";
    const admin = createClient(config.supabaseURL, config.adminKey, { global: { fetch: authFetch }, auth: { persistSession: false, autoRefreshToken: false } });
    if (!registry.accounts.length) {
      registry.accounts = Array.from({ length: approval.maxAccounts }, (_, index) => ({
        id: randomUUID(), email: `${approval.scope}-${index}@example.test`, password: randomBytes(24).toString("base64url"), cookies: [],
      }));
      save(); // Record generated IDs before any external mutation so partial setup is recoverable.
    }
    let lastGrant = 0;
    for (const [index, account] of registry.accounts.entries()) {
      const found = await admin.auth.admin.getUserById(account.id);
      let user = found.data?.user;
      if (found.error && found.error.status !== 404) throw new Error("Auth fixture lookup failed");
      if (!user) {
        const result = await admin.auth.admin.createUser({ id: account.id, email: account.email, password: account.password,
          email_confirm: true, app_metadata: { nextin_benchmark_scope: approval.scope } });
        if (result.error) throw new Error("Auth fixture creation failed");
        user = result.data.user;
      }
      if (!ownedAuthFixture(user, account, approval.scope) || !user.email_confirmed_at || user.is_anonymous) throw new Error("Unowned or unconfirmed Auth fixture");
      if (!account.expiresAt || account.expiresAt * 1000 < Date.now() + 600000) {
        await setTimeout(Math.max(0, 2250 - (Date.now() - lastGrant)));
        lastGrant = Date.now();
        // A fresh password grant must not initialize with an expired session:
        // SSR initialization would refresh it before the explicit sign-in.
        const cookies = new Map();
        const client = createServerClient(config.supabaseURL, config.publicKey, { global: { fetch: authFetch }, cookies: {
          getAll: () => [...cookies.values()],
          setAll: values => values.forEach(cookie => cookie.options?.maxAge === 0 ? cookies.delete(cookie.name) : cookies.set(cookie.name, { name: cookie.name, value: cookie.value })),
        } });
        const result = await client.auth.signInWithPassword({ email: account.email, password: account.password });
        if (result.error || result.data.user?.id !== account.id || !result.data.user.email_confirmed_at || !result.data.session?.expires_at)
          throw new Error("Real verified fixture sign-in failed");
        account.cookies = [...cookies.values()].filter(cookie => cookie.name.includes("-auth-token"));
        account.expiresAt = result.data.session.expires_at;
        save();
      }
      if (index % 25 === 0 || index === registry.accounts.length - 1) console.log(`Confirmed fixture sessions prepared: ${index + 1}/${registry.accounts.length}`);
    }
    console.log("Private session registry saved outside Git/CI artifacts. No application load sent.");
  } else if (command === "fixture") {
    stage = "bounded launch fixture creation";
    const { appCommit } = readAppState(config, approval);
    assertRunBudget(approval, registry.drops, scenario, true, appCommit);
    const profile = workload(scenario);
    if (registry.accounts.length < profile.actors + 1 || registry.drops.length >= approval.maxRuns) throw new Error("Fixture account/run budget exhausted");
    const [owner, ...accounts] = registry.accounts;
    const actors = accounts.slice(0, profile.actors).map(({ id, cookies, expiresAt }) => ({ id, cookies, expiresAt }));
    const runId = `${approval.scope}-r${String(registry.drops.length + 1).padStart(2, "0")}`;
    const plan = { id: randomUUID(), ownerId: owner.id, slug: `${runId}-${scenario}`,
      mode: profile.freshJoins ? "empty" : scenario === "admission" ? "waiting" : scenario,
      visitorIds: profile.freshJoins ? [] : actors.map(actor => actor.id) };
    const manifest = { version: 1, runId, scenario, targetFingerprint: config.fingerprint, appOrigin: config.appOrigin, appCommit,
      owner: { id: owner.id, cookies: owner.cookies, expiresAt: owner.expiresAt }, actors,
      drop: { id: plan.id, slug: plan.slug } };
    validateVerifiedActors(profile, manifest.owner, actors); // Reject stale sessions BEFORE seeding.
    const record = { plan, runId, scenario, appCommit, status: "planned" };
    registry.drops.push(record); save();
    const drop = await seedBenchmarkDrop(database, plan);
    manifest.drop = { id: drop.id, slug: drop.slug, capacity: drop.capacity, offerId: drop.offerId };
    for (const actor of actors) actor.entryId = drop.entries.find(entry => entry.visitor_id === actor.id)?.id;
    validateWorkloadFixture(manifest, scenario, config.fingerprint);
    assertInventory(await inspectInventory(database, plan));
    record.status = "prepared";
    writePrivateJSON(join(directory, `${runId}.json`), manifest); save();
    console.log(`Prepared scoped fixture ${runId} (${scenario}); not yet executed.`);
  } else {
    stage = "recorded fixture cleanup";
    if (registry.drops.some(record => ["running", "validating"].includes(record.status))) throw new Error("Wait for the active workload before cleanup");
    for (const record of registry.drops) {
      await removeBenchmarkDrop(database, record.plan);
      record.status = "cleaned"; save();
    }
    const [remaining] = await database`select (select count(*)::int from public.drops) as drops, (select count(*)::int from public.queue_entries) as entries`;
    if (remaining.drops || remaining.entries) throw new Error("Unrelated data remains; refusing Auth cleanup");
    if (command === "cleanup") {
      const admin = createClient(config.supabaseURL, config.adminKey, { global: { fetch: authFetch }, auth: { persistSession: false, autoRefreshToken: false } });
      for (const account of registry.accounts) {
        const found = await admin.auth.admin.getUserById(account.id);
        if (found.error?.status === 404) continue;
        if (found.error || !ownedAuthFixture(found.data?.user, account, approval.scope)) throw new Error("Unowned fixture; refusing deletion");
        const removed = await admin.auth.admin.deleteUser(account.id);
        if (removed.error) throw new Error("Scoped Auth cleanup failed");
        account.cookies = []; delete account.password; delete account.expiresAt; save();
      }
    }
    console.log(command === "cleanup" ? "Recorded launches and scope-verified Auth fixtures cleaned. No reset/truncate."
      : "Recorded launches cleaned; verified accounts retained for the next fresh repetition. No reset/truncate.");
  }
} catch (error) { reportBenchmarkFailure(error, stage); }
finally { await database?.end({ timeout: 1 }); }
