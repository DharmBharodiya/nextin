# Join optimization comparison — approved 2026-11-17, executed

Prepared 2026-11-16; the user explicitly answered "Approve comparison pilot" on
2026-11-17. The bounded pilot below has executed, with every failed run retained
and scoped cleanup verified. The October approval expired and its scope
was cleaned; it was not reused. This is an initial bounded comparison pilot,
not proof of the 1,000/minute target.

## Exact target and sources

- Separate benchmark-only Supabase project from `.env.benchmark.local`, fingerprint
  `684b7a15088d651412e101e61b8caddcf262623cb66cb2a894c8e1ad92e7f1ce`.
- Independent read-only verification: PostgreSQL 17.11, READ COMMITTED, verified
  CA/hostname, email confirmation enabled, zero users/drops, nine applied migration
  checksums matching, one pending migration, no Cron extension/jobs.
- Production-mode local app on `http://localhost:3200`; one owned server at a time.
- Baseline source: `3e272b1e56110fc28b6440f9025f6ad9c18fc3c5`, previously passed
  [CI 40925307686](https://github.com/DharmBharodiya/nextin/actions/runs/40925307686).
- Optimized source: `de0b157066a88a1fb4c64f2580d5b49f41fbde22`, passed
  [CI 43943359692](https://github.com/DharmBharodiya/nextin/actions/runs/43943359692).
  Reverify both exact runs before execution. Both use the same locked framework
  dependencies; the API comparison targets the single-call join change.
- Generator/harness: the current clean committed revision after required CI passes,
  recorded independently in each evidence file. Only these two app SHAs may run.

## Setup ceiling

1. Apply only the reviewed pending migration `0009_atomic-queue-join.sql`. It adds
   the trusted server-only join function; no table/data reset or prior SQL edit.
   Ten total migration sources, reviewed-set SHA-256:
   `04284d785040dfb4b8f99f7882d3e9c4eb6989094b299171b924ac1132e17c3b`.
   Both app versions use this same ten-migration database. The baseline continues
   to use its original transaction and does not call the new function.
2. Build both isolated clean app revisions **before** minting sessions. Save each
   build's source/target/scope state. Switching versions restarts an existing build;
   it does not rebuild while token lifetimes diminish.
3. Create at most **101** tagged confirmed test identities: one owner and 100
   visitors. Real SSR password grants remain paced at least 2.25 seconds apart,
   outside timing. Administrative confirmation does not test email delivery.
4. Maximum **1,001 Auth setup/verification/renewal/cleanup HTTP attempts**, counted
   at the SDK fetch boundary. Initial setup normally needs 303 and cleanup 202;
   the ceiling also reserves bounded resume/renewal work. Setup preserves two
   cleanup HTTP attempts per recorded account and stops before spending that reserve. Stop on provider errors
   and never alter provider limits. Validate token lifetime before every fixture.
5. New unique scope and private approval record with explicit confirmation/expiry,
   `migrationCount: 10`, the matching migration digest, the two `appCommits`,
   `maxAccounts: 101`, `maxAuthRequests: 1001`, `maxRuns: 6`, `maxRepetitions: 1`,
   `scenarios: ["smoke", "sequential", "burst"]`, Cron disabled. Do not create an
   approved record from the mere presence of this proposal.

## Fixed traffic ceiling

Run one of each profile per version, each on its own launch:

| Profile | Each app version | Both versions |
| --- | --- | --- |
| Smoke | 3 new joins, 1 VU; max 30s + 10s grace | 6 requests |
| Sequential | 100 fresh visitors, 1 VU; max 3m + 10s grace | 200 requests |
| Burst | 100 fresh visitors, 100 VUs; max 1m + 10s grace | 200 requests |

Total: **406 timed requests**, **six owner-read canaries**, **six launches**, and
at most **406 queue entries** over the pilot. Capacity one and offer TTL 600 seconds
on every launch. Use the same 100 visitor accounts but never reuse a visitor/drop
pair. No admission, claim, polling or sustained profile is included in this pilot.
No extra smoke, retries or replacement run is automatic; failed/cleaned slots count.

Keep the same five-connection app pool, observer, ten-second HTTP deadline, k6
version, host, database, workload and instrumentation. Run baseline then optimized;
record order/cache/dead-tuple limitations. One repetition per profile/version is
a pilot, not a precise capacity estimate or statistical improvement claim.

The known baseline burst may overload. Stop that run at unchanged thresholds,
retain all failures/interrupted traffic, let pending SQL drain and verify inventory
before cleanup or any subsequent run. Never silently label an aborted response
as a rollback or a later committed entry as a successful HTTP request. Stop all
traffic on authorization, target/source mismatch, invariant or observer failure.

## Evidence and cleanup

Record actual HTTP count/RPS/p50/p95/p99/errors, new joins versus duplicate responses,
before/after/post-drain inventory, contention and process CPU/memory where observable.
Hosted database CPU/memory remains unavailable. Preserve original failed results.
For censored timeout/abort baselines, report outcomes rather than an invented
percentage latency improvement. Source-scoped success and tail latency must remain
separate from the historical October data.

Clean only recorded launches and scope-verified Auth users; verify zero project
records afterward. No truncate, reset, unrelated deletion or Cron installation.
Stop the owned server. Development `.env.local`, data and Cron remain excluded.

After reviewing this pilot, a separate exact approval is required for the 1,001-
identity/1,000-joins-per-minute comparison. Passing this pilot alone does not
establish that throughput or finish all Day 5 performance work.

## Outcome

All six slots, 406 timed requests and six canaries were used. Baseline smoke and
sequential passed; its burst had 100 timeouts. All optimized profiles passed,
including 100/100 burst joins. Sequential p95 was 665.462 → 272.640 ms (59.03%
lower in this one-batch pilot). No sustained capacity claim is implied.
[Full report and source/measurement limits](../docs/QUEUE_COMPARISON.md).
All 101 test identities and scoped launches were cleaned; read-only verification
found zero project records, ten migrations and no Cron. Both servers stopped.
No replacement or larger workload is authorized by this completed pilot.
