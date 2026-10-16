# Controlled Day 5 benchmarks

No benchmark target or load budget is approved yet. `preflight.mjs` is read-only:
it does not migrate, seed, authenticate users, install Cron or send application load.
Do not substitute the development environment. Follow the checkpoint/CI gate in
AGENTS and the audit/measurement policy in [DAY_5](../docs/DAY_5.md).

Create a new empty benchmark-only Supabase project. Keep credentials in ignored
`.env.benchmark.local`, separate from `.env.local`, with these names:

```text
BENCHMARK_APP_ORIGIN=http://localhost:3200
BENCHMARK_SUPABASE_URL
BENCHMARK_SUPABASE_PUBLISHABLE_KEY
BENCHMARK_SUPABASE_ADMIN_KEY
BENCHMARK_DATABASE_URL
BENCHMARK_DATABASE_SSL_CA_PATH=.certs/benchmark-ca.crt
```

Use the project's port-5432 session pooler URL, with the actual URL-encoded password,
and its downloaded database CA. Enable email/password and keep confirmation enabled.
Never put an admin key in the app, k6 environment, fixture session file, client or CI.
The admin key is reserved for explicitly approved isolated Auth fixture provisioning.

Run `node benchmarks/preflight.mjs` for sanitized read-only evidence: a stable target
fingerprint (excluding passwords/keys), project separation, verified TLS/hostname,
Auth settings, database version/isolation, user/drop counts, migration hashes and
Cron state. Raw errors, URLs, keys and certificate contents are not printed.

After preflight, review pending migrations and approve the exact target fingerprint,
fixture/account budget, bounded scenarios, Cron setting and scoped cleanup before
any database setup or traffic. A configuration file's presence is not load approval.
The app must be built independently with the benchmark public Auth settings and
database; ordinary `.env.local` must never be picked up by its build/runtime.

Supabase's documented token endpoint default is 150 requests per five minutes,
including password and refresh grants. Provision/sign in outside timing, pace setup
and ensure sessions remain valid through the entire workload. Do not relax auth or
count duplicate requests as fresh joins to work around this limit.

Sources: [Supabase rate limits](https://supabase.com/docs/guides/auth/rate-limits),
[k6 arrival rates](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/).
