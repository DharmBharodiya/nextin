# Controlled Day 5 benchmarks

The historical October baseline attempts and failures are documented in
[its exact bounds and outcome](APPROVAL.md). Its approval expired; the November
comparison is a separate proposal requiring fresh approval. `preflight.mjs` is read-only:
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

## Reproducible workloads

`workloads.mjs` defines smoke plus the six Day 5 profiles. Sustained uses one minute
at 1,000 new joins/minute on one drop, 50 preallocated VUs and at most 100 VUs.
It needs 1,000 distinct prepared visitors plus an organizer. This replaces the
initial two-minute/2,000-visitor proposal to keep paced password sessions valid
without changing provider limits. Each repetition uses a fresh drop and the same
visitor pool; no visitor/drop pair repeats. Record session preparation time.

The other budgets are 100 sequential joins, 100 simultaneous joins, 100 publish
requests across ten VUs authenticated as the same organizer, 100 claim requests
across twenty recipient VUs, and 600 polls across 100 visitors with ten-second sleeps.
Admission seeds 1,000 waiting entries; its HTTP request rate is not admission
throughput. Polling uses real waiting/offered/confirmed fixtures. All executors have
fixed maximum durations. Smoke is three real joins after approval.

`nextin.k6.js` accepts only an explicitly matching target fingerprint and a manifest
of real confirmed SSR sessions, with enough token lifetime for the full run plus
two minutes. It aborts on authentication errors and application failures. A 200
join is counted separately and fails a fresh-join workload. Dropped sustained
iterations fail the target-rate check. Claims must create exactly once; hashed
proof samples can be compared without writing confirmation references to logs.

Use pinned k6 v2.3.0. Offline `k6 inspect --execution-requirements` with explicit flags
`--env NEXTIN_BENCHMARK_INSPECT=1 --env NEXTIN_BENCHMARK_SCENARIO=<profile>` validates
options without fixtures or network. Inspect does not inherit shell variables by
default. Running in inspection mode aborts before HTTP. Actual
execution requires approved fixture setup and the runner; never run it against the
ordinary dev server. Credentials/session artifacts belong only in ignored
`.benchmarks/`, which is excluded from Git and CI browser artifacts. Full URLs,
participant identities, cookie values and response dumps are excluded from metrics.

`fixtures.mjs` creates one recorded launch transactionally, with real waiting,
offered and confirmed states. `observe.mjs` checks capacity, membership/number
uniqueness, immutable claim coherence/deadlines and FIFO in one SQL snapshot. Its
separate contention samples contain counts only and never reset database stats.
The fixture SQL is tested using six disposable CI identities; hosted Auth/account
creation and benchmark execution remain gated separately.

## Approved setup commands

For the proposed November comparison, read
[COMPARISON_APPROVAL.md](COMPARISON_APPROVAL.md); it is not authorized by the
historical October baseline. Fresh private approval must include `migrationCount`,
the reviewed migration digest, one/two explicit full `appCommits`, and
`maxRepetitions` (one or two per scenario per app), as well as the existing target,
scope, finite budgets, expiry and actual user confirmation. Old records lacking
these fields fail before network. Failed/cleaned attempts still consume slots;
switching the app source does not refund the total budget.

Migration setup accepts only the reviewed count and intact ordered prefix of
known hashes/timestamps; a gap, duplicate or changed applied checksum stops setup.
The repository contains ten migration sources now; no count is silently inferred from an
old nine-migration approval.

Review [the concrete approval proposal](APPROVAL.md) first. After explicit consent,
record the matching target fingerprint, migration digest, scope, expiry, allowed
scenarios and finite budgets in ignored `.benchmarks/approval.json`. No approved
record exists initially. Missing, expired or mismatched approval fails before network.

Run `node benchmarks/prepare.mjs migrate`, then `provision`, then `fixture <profile>`.
Provision uses Admin only for recorded, tagged test accounts and generates real
confirmed SSR sessions with paced password grants. Generated IDs/passwords are
recorded privately before external creation so an interruption can be resumed.
Existing users must match recorded ID/email and server-owned scope metadata.
Session lifetime is checked before seeding. Setup creates no app load or Cron job.

The fixture command returns a private run identifier for the guarded runner. It
records a run before creation, creates one launch atomically and never reuses its
visitor/drop pairs. `node benchmarks/prepare.mjs cleanup` deletes only recorded
launches by ID/owner/slug, then verifies no unrelated data remains before deleting
scope-verified Auth fixtures. Partial setup/cleanup is resumable; no reset/truncate.
Stop and inspect failures rather than broadening a query or raising a budget silently.

Use `node benchmarks/prepare.mjs cleanup-drops` after a completed run and before
preparing the next one. It removes only recorded launches and retains the verified
account/session pool. Run slots stay consumed; data cleanup does not reset budgets.
Setup and execution enforce one smoke per approved app (plus any separately
approved replacement) and the approved one/two attempts per other profile/app;
the total run ceiling remains shared. An unused slot cannot authorize extra traffic.
Both cleanup commands refuse an active validating/running workload. After all
evidence is saved, `cleanup` also removes scope-verified test accounts. Interrupted
run records require investigation/recovery before cleanup. Dead tuples, provider
autovacuum and cache warming are recorded comparison limitations; no shared vacuum,
stats reset or destructive database reset is performed.

## Separate production app

After setup approval, run `node benchmarks/app.mjs build`. It creates a clean,
detached worktree under ignored `.benchmarks/`, installs the locked dependencies
and builds the exact committed revision. The checkout may contain no local env
files. The build receives only public benchmark Auth settings and the app origin;
the database password and admin key are excluded.

Run `node benchmarks/app.mjs serve` in a separate terminal. Runtime receives only
the benchmark database/verified CA and public Auth settings, never the admin key.
The child environment excludes development credentials, TLS/debug overrides and
other test secrets. Its source SHA, target and owned process ID are recorded.
Stop with Ctrl+C in that terminal; it terminates only its own child process.
Fixture manifests record that actual app revision, so later documentation commits
cannot silently relabel the application under measurement.

For a two-source comparison, use `node benchmarks/app.mjs build <approved-full-sha>`
for each revision **before** provisioning sessions. Per-revision build state stays
inside the private scope. Start an existing build with
`node benchmarks/app.mjs serve <approved-full-sha>`, stop it before switching,
then serve the other saved build. Both use the same origin/database and retain
the public-build/server-runtime credential separation. Unapproved revisions,
mismatched build state and simultaneous servers are refused. Every registry run
is bound to its app revision; the runner requires clean committed harness source
and records its own SHA separately from the measured app SHA.

## Guarded measurements

Run `node benchmarks/run.mjs <runId>` only after explicit approval, setup and app
startup. It consumes a prepared run once, checks app SHA/target/session lifetime,
rejects foreign data or changed Cron/isolation, and uses one owner-read canary to
verify actual app Auth/database agreement before k6. The child receives only safe
OS variables and private manifest paths; no database URL, Admin key, debug flags
or inherited k6 configuration. Anonymous usage reporting is disabled.

The runner keeps private raw k6 summary/point/log files and evidence with before/
after inventory plus samples every 2.5 seconds. Database sampling adds two read-only
queries per interval. Windows process samples record cumulative CPU seconds, working
set and private memory for the recorded app/generator PIDs; unavailable samples stay
null. A shared local host and observer subprocess/query overhead limit comparison;
hold instrumentation constant. Hosted database CPU/memory is explicitly unavailable.

The summary retains actual RPS, p50/p95/p99, errors, new joins/retries and dropped
iterations. Admission throughput uses persisted offer delta per measured scenario
second, separately from HTTP request rate. Every claim response contributes only a
SHA-256 proof digest; all 100 samples must agree with one durable claim. Missing
metrics are null and cannot pass verification. Failed/incomplete runs retain evidence
and are not repeated automatically. Stop on invariant or observer failure; k6 has
fixed durations plus a runner watchdog. An aborted request does not prove SQL stopped.
The runner never auto-deletes failed data; use scoped cleanup after investigation.
