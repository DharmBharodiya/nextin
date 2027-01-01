# Isolated API baseline — 2026-10-29

**Result: partial baseline; high-rate joining failed.** All six workload types
were attempted. Do not claim 1,000 joins/minute or support for 100 simultaneous
new joins. Passing endpoint measurements below are genuine but narrowly scoped.

Measured app: `3e272b1e56110fc28b6440f9025f6ad9c18fc3c5`, Next.js 16.4.3, production
mode on localhost:3200. The engine was unchanged across runs. Harness fixes were
committed, pushed and independently CI-verified before subsequent traffic.
Full-precision sanitized [JSON evidence](metrics/2026-10-29-api.json) retains every
run, inventory snapshots, contention and process-resource samples. Private raw
k6 points/logs remain ignored; no account credentials or claim references are
published. The [approval](../benchmarks/APPROVAL.md) records bounds and scope.

## Environment and method

- Separate benchmark-only Supabase PostgreSQL 17.11; READ COMMITTED; verified
  certificate and hostname; all nine existing migrations, no new migration.
- Cron disabled, application pool five connections, separate one-connection
  observer. No Redis, settings relaxation, database reset or shared-data load.
- 1,001 real email-confirmed test identities, created through Admin and signed
  in through actual SSR password sessions. Account setup/renewal is outside timing;
  this does not test mailbox delivery. No identities or responses were fabricated.
- Windows 10.0.26300, Ryzen 7 5800H, 16 logical CPUs, 16,476,778,496 bytes host RAM,
  Node 22.13.1, k6 2.3.0. App and generator share the same machine. Supabase compute
  tier, database CPU/memory and network RTT were not independently measured.
- Fixed workload definitions, fresh launch per attempt, real unique visitor/drop
  pairs for fresh joins, 600-second offer TTL. No cache/statistics reset. Reused
  accounts, cache warming and sequential execution can affect repetitions.
- Ten-second k6 HTTP deadline. Database/inventory samples every 2.5 seconds add
  two read-only queries per interval; process sampling also adds observer overhead.
  Keep instrumentation fixed for any future comparison.

| Profile | Configured workload and maximum duration |
| --- | --- |
| Sequential | One VU, 100 new visitors, 3 minutes + 10-second grace |
| Sustained | 1,000 new arrivals/minute for one minute; 50 preallocated / 100 maximum VUs; 10-second grace |
| Burst | 100 VUs, one new visitor each, one minute + 10-second grace |
| Admission | 10 organizer VUs × 10 publish requests; 1,000 waiting visitors / capacity 1,000; two minutes + 10-second grace |
| Claims | 20 VUs × five requests for one real recipient/offer; capacity one; one minute + 10-second grace |
| Polling | 100 VUs × six reads with ten-second sleeps; 33 confirmed / 33 active / 34 waiting; 90 seconds + 10-second grace |

## Every attempt

Latency columns are milliseconds. HTTP requests count completed responses/timeouts,
not all interrupted iterations or all database commits. Error percentages use
that completed-request denominator. Individual raw values are in JSON; displayed
numbers are rounded. Do not average per-run percentiles into a combined percentile.

| Run | Profile | Outcome | HTTP requests | HTTP errors | RPS | p50 | p95 | p99 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 01 | Smoke | Connection mapping failed | 3 | 100% | — | — | — | — |
| 02 | Replacement smoke | Passed | 3 | 0% | 1.84 | 546.35 | 591.32 | 595.31 |
| 03 | Sequential, 1 VU | Passed | 100 | 0% | 2.21 | 448.76 | 502.17 | 527.06 |
| 04 | Sustained target, 50–100 VUs | Failed/aborted | 19 | 73.68% | 1.70 | 9,999.21 | 9,999.67 | 9,999.96 |
| 05 | Claims, 20 VUs | Proof gate failed | 100 | 0% | 46.11 | 344.06 | 878.48 | 918.67 |
| 06 | Claims, 20 VUs | Passed | 100 | 0% | 62.51 | 213.60 | 760.38 | 809.89 |
| 07 | Admission, 10 VUs | Passed | 100 | 0% | 13.11 | 672.81 | 1,059.38 | 1,300.99 |
| 08 | Polling, 100 VUs | Passed | 600 | 0% | 9.17 | 241.49 | 2,341.54 | 2,537.06 |
| 09 | Admission, 10 VUs | Passed | 100 | 0% | 14.04 | 639.95 | 1,002.61 | 1,200.61 |
| 10 | Polling, 100 VUs | Summary export failed | 600* | 0%* | — | 672.25* | 2,325.41* | 2,534.19* |
| 11 | Sequential, 1 VU | Passed | 100 | 0% | 2.07 | 475.79 | 549.51 | 655.65 |
| 12 | Burst, 100 VUs | Failed | 100 | 100% | 9.97 | 9,998.77 | 9,999.52 | 9,999.90 |

*Run 10 values were recovered from 600 retained raw k6 request-duration points,
with linearly interpolated R7 quantiles and 600 passing application checks. The
k6 summary was not exported; these are separately identified raw calculations,
not a verified runner pass or a replacement execution. RPS is not reconstructed.
Run 01's zero-duration connection failures are not application performance data.

## Correctness and admission throughput

- Runs 07/09 each persisted **1,000 active offers** against capacity 1,000, from
  1,000 waiting entries. Entire scenario durations were 7.6300054 / 7.1237508 seconds:
  **131.061506 / 140.375489 offers per scenario-second**. These denominators include
  all 100 publish requests; HTTP RPS is a different metric. These are two repetitions,
  not a before/after optimization.
- Run 06 created **one claim plus 99 identical retries** across 20 VUs, in
  1.59981 seconds. All 100 canonical immutable-proof hashes agreed; exactly one
  durable claim remained. Its 62.51 RPS is a short retry burst, not sustained capacity.
  Run 05 had one saved claim and 99 HTTP retries but failed the old property-order-
  sensitive hash check. It remains failed verification rather than being relabeled.
- Sequential runs each saved 100 unique memberships with zero duplicate joins.
- Polling preserved 33 confirmed, 33 offered and 34 waiting memberships per run;
  1,200 total responses had zero HTTP/application errors. Only the first run passed
  the complete export/verification gate.
- The 1,000/minute target aborted after 11.1977098 seconds with 79 dropped
  iterations and 14 timeouts among 19 completed requests. Five joins received
  successful responses. Its immediate inventory had 60 entries; after outstanding
  work drained, **106 unique FIFO entries** remained, one active offer, capacity one.
- The burst had 100 timeouts and zero successful HTTP joins. Immediate inventory
  had 45 entries; after drain, **100 unique FIFO entries** and one active offer
  remained. A timed-out request can commit: persisted entries are not successful
  HTTP throughput. Clients must retain the existing idempotent retry behavior.
- All recorded before/after, post-drain and **116 sampled inventory checks** respected
  uniqueness, FIFO, capacity, claim identity and claim deadlines. No deadlock counter
  increase was observed. These samples supplement database constraints and the 42
  passing real-PostgreSQL integration tests; they do not prove arbitrary future load.

## Contention, resources and remaining work

Sustained joining sampled up to four lock waiters/blocked backends. Source review
shows join transactions retain the per-drop lock across multiple client/database
round trips, followed by separate admission and snapshot requests. This is the
leading optimization candidate; network latency, connection-pool queues and shared
generator overhead have not been isolated causally. Increasing the pool alone
does not remove the required per-drop serialization.

Sampled app peak working set: **220,917,760 bytes** (210.68 MiB). Generator peak:
**333,643,776 bytes** (318.19 MiB). JSON records per-run cumulative CPU deltas and
sampled memory; single-sample CPU deltas remain null. Sampling misses short peaks,
does not measure total host utilization and excludes unavailable hosted DB metrics.

No product performance optimization was applied, so there is **no measured
improvement percentage**. Next: reduce network round trips under the join lock
while preserving all constraints/idempotency, run PostgreSQL concurrency tests,
then obtain approval for an exact bounded before/after benchmark. Keep the same
environment, dataset, deadlines, instrumentation and workload. Do not silently
raise timeouts, remove checks or present failed targets as supported capacity.

Second sustained and burst attempts were deliberately not run after their known
overload failures. Twelve of fourteen approved run slots were consumed. The
baseline is incomplete, and public high-traffic deployment remains blocked on
join throughput/recovery hardening. See [Day 5](DAY_5.md) for fixes and CI history.

## Cleanup verification

All 1,001 scope-verified test accounts and all recorded launches were removed.
Read-only verification returned zero users, launches, queue entries, offers and
claims. Nine migrations remain; Cron is absent. The owned benchmark server was
verified stopped. No development records, reset or truncate was involved.
The Auth budget ledger charged 7,687 of 8,008 units, including a conservative
500-unit reserve for previously uninstrumented SDK requests; 7,687 is an upper
budget charge, not a measured exact HTTP count. No credentials were committed.
