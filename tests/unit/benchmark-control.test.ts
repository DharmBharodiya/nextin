// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { validateApproval, ownedAuthFixture, childEnvironment, appEnvironment, assertRunBudget, loopbackHosts, budgetedAuthFetch, approvedAppCommit, assertMigrationHistory } from "../../benchmarks/control.mjs";
const now = Date.UTC(2026, 9, 15);
const appA = "a".repeat(40);
const appB = "b".repeat(40);
const records = (values: Array<{ scenario: string; status?: string }>) => values.map(value => ({ ...value, appCommit: appA }));
it("counts every actual Auth HTTP attempt and refuses traffic after the finite budget", async () => {
  let requests = 0;
  const network = vi.fn(async () => new Response("{}"));
  const guarded = budgetedAuthFetch(() => { if (requests >= 2) throw new Error("budget exhausted"); requests++; }, network);
  await guarded("https://fixture.invalid");
  await guarded("https://fixture.invalid");
  await expect(guarded("https://fixture.invalid")).rejects.toThrow("budget exhausted");
  expect(network).toHaveBeenCalledTimes(2);
  expect(requests).toBe(2);
});
it("initializes a fresh SSR password session without an implicit refresh request", async () => {
  const network = vi.fn(async (input: RequestInfo | URL) => {
    expect(String(input)).toContain("/auth/v1/token");
    return new Response(JSON.stringify({ error: "invalid_grant", error_description: "Offline fixture" }),
      { status: 400, headers: { "Content-Type": "application/json" } });
  });
  const client = createServerClient("https://fixture.supabase.co", "offline-public-key", {
    global: { fetch: budgetedAuthFetch(() => {}, network) }, cookies: { getAll: () => [], setAll: () => {} },
  });
  const result = await client.auth.signInWithPassword({ email: "offline@example.test", password: "offline" });
  expect(result.error).toBeTruthy();
  expect(network).toHaveBeenCalledTimes(1);
  expect(String(network.mock.calls[0]?.[0])).toContain("grant_type=password");
});
const approval = () => ({ version: 1, approved: true, targetFingerprint: "a".repeat(64), appOrigin: "http://localhost:3200",
  scope: "nextin-bench-offline-test", cron: "disabled", allowMigrations: true, allowAuthFixtures: true, allowCleanup: true,
  confirmation: "Offline unit fixture only", expiresAt: new Date(now + 86400000).toISOString(), maxAccounts: 1001, maxRuns: 13,
  maxAuthRequests: 8008, migrationDigest: "c".repeat(64), migrationCount: 10, appCommits: [appA], maxRepetitions: 2, scenarios: ["smoke", "sustained"] });
it("requires explicit matching approval with finite budgets, expiry and allowed scenarios", () => {
  expect(validateApproval(approval(), "a".repeat(64), now).maxRuns).toBe(13);
  for (const mismatch of [{ approved: false }, { targetFingerprint: "b".repeat(64) }, { cron: "enabled" }, { allowCleanup: false },
    { confirmation: "" }, { expiresAt: new Date(now - 1).toISOString() }, { maxAccounts: 1002 }, { maxRuns: 14 },
    { maxAuthRequests: 8009 }, { scenarios: ["unknown"] }, { scope: "../../production" }, { migrationDigest: "" },
    { migrationCount: undefined }, { migrationCount: 0 }, { migrationCount: 65 }, { appCommits: [] },
    { maxRepetitions: undefined }, { maxRepetitions: 0 }, { maxRepetitions: 3 },
    { appCommits: [appA, appA] }, { appCommits: [appA, appB, "c".repeat(40)] }, { appCommits: ["HEAD"] }])
    expect(() => validateApproval({ ...approval(), ...mismatch }, "a".repeat(64), now)).toThrow();
});
it("only recognizes a recorded account with the exact server-owned scope tag and email", () => {
  const account = { id: "recorded-id", email: "recorded@example.test" };
  const user = { ...account, app_metadata: { nextin_benchmark_scope: "owned-scope" } };
  expect(ownedAuthFixture(user, account, "owned-scope")).toBe(true);
  expect(ownedAuthFixture({ ...user, id: "other" }, account, "owned-scope")).toBe(false);
  expect(ownedAuthFixture({ ...user, email: "other@example.test" }, account, "owned-scope")).toBe(false);
  expect(ownedAuthFixture(user, account, "another-scope")).toBe(false);
});
it("pins the canary's IPv4 or IPv6 loopback without permitting an external load target", () => {
  expect(loopbackHosts("::1")).toEqual({ localhost: "::1" });
  expect(loopbackHosts("127.0.0.1")).toEqual({ localhost: "127.0.0.1" });
  expect(() => loopbackHosts("192.0.2.1")).toThrow("loopback");
});
it("permits one replacement smoke only when separately authorized, without changing other profile budgets", () => {
  const limits = { ...approval(), maxRuns: 14, extraSmokeAttempts: 1 };
  expect(() => validateApproval(limits, "a".repeat(64), now)).not.toThrow();
  expect(() => assertRunBudget(limits, records([{ scenario: "smoke" }]), "smoke", true)).not.toThrow();
  expect(() => assertRunBudget(limits, records([{ scenario: "smoke" }, { scenario: "smoke" }]), "smoke", true)).toThrow();
  expect(() => assertRunBudget(limits, records([{ scenario: "sustained" }, { scenario: "sustained" }]), "sustained", true)).toThrow();
  expect(() => validateApproval({ ...limits, extraSmokeAttempts: 2 }, "a".repeat(64), now)).toThrow();
});
it("enforces each profile's repetitions without refunding failed or cleaned attempts", () => {
  const limits = approval();
  expect(() => assertRunBudget(limits, [], "smoke", true)).not.toThrow();
  expect(() => assertRunBudget(limits, records([{ scenario: "smoke", status: "cleaned" }]), "smoke", true)).toThrow("per-scenario");
  const attempts = records([{ scenario: "sustained", status: "failed" }, { scenario: "sustained", status: "cleaned" }]);
  expect(() => assertRunBudget(limits, attempts, "sustained")).not.toThrow();
  expect(() => assertRunBudget(limits, attempts, "sustained", true)).toThrow("still count");
  expect(() => assertRunBudget({ ...limits, maxRuns: 1 }, attempts, "sustained")).toThrow("total");
  expect(() => assertRunBudget(limits, [], "unapproved", true)).toThrow();
});
it("binds each comparison attempt to an approved full revision without refunding another revision's failed slots", () => {
  const limits = { ...approval(), appCommits: [appA, appB], maxRuns: 26 };
  expect(() => validateApproval(limits, "a".repeat(64), now)).not.toThrow();
  expect(approvedAppCommit(limits, appB)).toBe(appB);
  expect(() => approvedAppCommit(limits, "c".repeat(40))).toThrow("revision");
  const attempts = records([{ scenario: "sustained", status: "failed" }, { scenario: "sustained", status: "cleaned" }]);
  expect(() => assertRunBudget(limits, attempts, "sustained", true, appB)).not.toThrow();
  expect(() => assertRunBudget(limits, attempts, "sustained", true, appA)).toThrow();
  expect(() => assertRunBudget(limits, [{ scenario: "smoke", appCommit: "c".repeat(40) }], "smoke", true, appA)).toThrow();
  expect(() => assertRunBudget(limits, [{ scenario: "smoke" }], "smoke", true, appA)).toThrow();
  expect(() => assertRunBudget({ ...limits, maxRuns: 2 }, attempts, "sustained", true, appB)).toThrow("total");
  expect(() => assertRunBudget({ ...limits, maxRepetitions: 1 }, records([{ scenario: "sustained" }]), "sustained", true, appA)).toThrow();
});
it("migrates only the reviewed count and an intact prefix of the approved migration history", () => {
  const files = [{ hash: "first", folderMillis: 1 }, { hash: "second", folderMillis: 2 }];
  expect(() => assertMigrationHistory(files, [], 2)).not.toThrow();
  expect(() => assertMigrationHistory(files, [{ hash: "first", created_at: "1" }], 2)).not.toThrow();
  for (const applied of [[{ hash: "second", created_at: "2" }], [{ hash: "changed", created_at: "1" }],
    [{ hash: "first", created_at: "1" }, { hash: "first", created_at: "1" }]])
    expect(() => assertMigrationHistory(files, applied, 2)).toThrow("history");
  expect(() => assertMigrationHistory(files, [], 1)).toThrow("count");
});
it("never inherits elevated credentials, test secrets or security/debug overrides into app/k6 children", () => {
  const environment = childEnvironment({ PATH: "fixture-path", SystemRoot: "fixture-root", BENCHMARK_SUPABASE_ADMIN_KEY: "private",
    DATABASE_URL: "private", E2E_TEST_PASSWORD: "private", NODE_OPTIONS: "--insecure", NODE_TLS_REJECT_UNAUTHORIZED: "0", K6_HTTP_DEBUG: "full" });
  expect(environment).toEqual({ PATH: "fixture-path", SystemRoot: "fixture-root" });
});

it("only gives the build public Auth settings and reserves verified database configuration for runtime", () => {
  const config = { appOrigin: "http://localhost:3200", supabaseURL: "https://fixture.supabase.co", publicKey: "sb_publishable_fixture",
    databaseURL: "private-database-fixture", caPath: ".certs/benchmark-ca.crt", adminKey: "sb_secret_private_fixture" };
  const incoming = { PATH: "fixture-path", DATABASE_URL: "wrong-database", BENCHMARK_SUPABASE_ADMIN_KEY: "private", NODE_ENV: "development" };
  const build = appEnvironment(config, false, incoming);
  expect(build.APP_URL).toBe(config.appOrigin);
  expect(build.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe(config.publicKey);
  expect(build.NODE_ENV).toBe("production");
  expect(build).not.toHaveProperty("DATABASE_URL");
  expect(JSON.stringify(build)).not.toContain("private");
  const runtime = appEnvironment(config, true, incoming);
  expect(runtime.DATABASE_URL).toBe(config.databaseURL);
  expect(runtime.DATABASE_SSL_CA_PATH).toMatch(/benchmark-ca\.crt$/);
  expect(runtime).not.toHaveProperty("BENCHMARK_SUPABASE_ADMIN_KEY");
  expect(runtime).not.toHaveProperty("NODE_TLS_REJECT_UNAUTHORIZED");
});
