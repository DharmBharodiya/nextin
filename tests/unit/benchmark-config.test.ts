// @vitest-environment node
import { expect, it } from "vitest";
import { validateBenchmarkEnvironment } from "../../benchmarks/config.mjs";

const project = "aaaaaaaaaaaaaaaaaaaa";
const other = "bbbbbbbbbbbbbbbbbbbb";
const environment = () => ({
  BENCHMARK_APP_ORIGIN: "http://localhost:3200",
  BENCHMARK_SUPABASE_URL: `https://${project}.supabase.co`,
  BENCHMARK_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_unit_fixture",
  BENCHMARK_SUPABASE_ADMIN_KEY: "sb_secret_unit_fixture",
  BENCHMARK_DATABASE_URL: `postgresql://postgres.${project}:fixture@aws-0-fixture.pooler.supabase.com:5432/postgres?sslmode=verify-full`,
  BENCHMARK_DATABASE_SSL_CA_PATH: ".certs/benchmark-ca.crt",
});

it("pins a separate project and deterministic noncredential target fingerprint", () => {
  const config = validateBenchmarkEnvironment(environment(), { NEXT_PUBLIC_SUPABASE_URL: `https://${other}.supabase.co` });
  expect(config.appOrigin).toBe("http://localhost:3200");
  expect(config.fingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(validateBenchmarkEnvironment({ ...environment(), BENCHMARK_DATABASE_URL: environment().BENCHMARK_DATABASE_URL.replace(":fixture@", ":changed@") }).fingerprint).toBe(config.fingerprint);
});

it("never falls back to ordinary application credentials", () => {
  expect(() => validateBenchmarkEnvironment({}, { NEXT_PUBLIC_SUPABASE_URL: environment().BENCHMARK_SUPABASE_URL })).toThrow("Missing BENCHMARK_APP_ORIGIN");
});

it.each(["https://production.test", "http://localhost:3000", "http://localhost:3200/", "http://localhost:3200@attacker.test"])("rejects another app origin %s", value => {
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_APP_ORIGIN: value })).toThrow("Benchmark app");
});

it("rejects the same development Auth project or database even with different passwords", () => {
  expect(() => validateBenchmarkEnvironment(environment(), { NEXT_PUBLIC_SUPABASE_URL: environment().BENCHMARK_SUPABASE_URL })).toThrow("matches the development");
  expect(() => validateBenchmarkEnvironment(environment(), { DATABASE_URL: environment().BENCHMARK_DATABASE_URL.replace(":fixture@", ":other@") })).toThrow("matches the development");
});

it("rejects mismatched Auth/database projects and external database hosts", () => {
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_DATABASE_URL: environment().BENCHMARK_DATABASE_URL.replace(project, other) })).toThrow("same project");
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_DATABASE_URL: "postgresql://fixture:private@attacker.test:5432/postgres" })).toThrow("Supabase direct/session");
});

it("rejects elevated public keys and unprivileged provisioning keys", () => {
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_SUPABASE_PUBLISHABLE_KEY: "sb_secret_private_value" })).toThrow("publishable/anon");
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_SUPABASE_ADMIN_KEY: "sb_publishable_fixture" })).toThrow("secret/service-role");
});

it.each(["disable", "allow", "prefer"])("rejects weakened TLS mode %s", mode => {
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_DATABASE_URL: environment().BENCHMARK_DATABASE_URL.replace("verify-full", mode) })).toThrow("with TLS");
});

it("requires a dedicated ignored certificate path without disclosing invalid values", () => {
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_DATABASE_SSL_CA_PATH: "" })).toThrow("Missing BENCHMARK_DATABASE_SSL_CA_PATH");
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_DATABASE_SSL_CA_PATH: "../../private.crt" })).toThrow("ignored .certs");
  expect(() => validateBenchmarkEnvironment({ ...environment(), BENCHMARK_SUPABASE_URL: "https://private-value@attacker.test" })).toThrow(/^Use the canonical hosted Supabase project URL\.$/);
});
