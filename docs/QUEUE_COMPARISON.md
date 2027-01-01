# Queue join comparison — 2026-11-17

The optimized app completed 100/100 simultaneous visitor joins without errors;
the baseline returned 100 timeouts. Sequential p95 latency fell from 665.46229 ms
to 272.64025 ms: an **observed 59.03% reduction** in this controlled pilot.
This is one run per workload/version, not a sustained-capacity or production SLO.
The 1,000-joins/minute workload was not included or executed.

Full-precision sanitized [measurement JSON](metrics/2026-11-17-queue-comparison.json)
retains all six attempts, including the failed baseline burst and its post-drain
inventory. Private raw k6 summaries/points/logs and session manifests remain ignored.
The [approved proposal](../benchmarks/COMPARISON_APPROVAL.md) defines the exact scope.

## Controlled sources and environment

| Component | Exact source / setting |
| --- | --- |
| Baseline app | `3e272b1e56110fc28b6440f9025f6ad9c18fc3c5`, [passing CI](https://github.com/DharmBharodiya/nextin/actions/runs/40925307686) |
| Optimized app | `de0b157066a88a1fb4c64f2580d5b49f41fbde22`, [passing CI](https://github.com/DharmBharodiya/nextin/actions/runs/43943359692) |
| Harness | `c845f9a13319c9f499f3ba739694735c3d148d6e`, [passing CI](https://github.com/DharmBharodiya/nextin/actions/runs/43945570862) |
| Runtime | Both Next.js 16.4.3 / Node 22.13.1, independently built production apps on localhost:3200 |
| Database | Same isolated Supabase PostgreSQL 17.11, READ COMMITTED, verified CA/hostname, ten reviewed migrations, no Cron |
| Dataset | Same 101 confirmed test accounts, fresh drop per run, unique visitor/drop memberships, capacity one, offer TTL 600 seconds |
| Limits | Same five-connection app pool, ten-second HTTP deadline, k6 2.3.0, 2.5-second observer interval |
| Host | Windows 10.0.26300, Ryzen 7 5800H, 16 logical CPUs, 16,476,778,496 bytes RAM; app and generator share the host |

Exact push runs and latest-attempt `validate` jobs for all sources were independently
reverified through the authenticated GitHub API before setup. The app dependency
lockfiles are identical. The backend source difference is limited to `queue.ts`:
the optimized path calls the atomic join function once instead of keeping the
drop lock across client/database round trips. Frontend recovery changes do not
participate in these direct API workloads. Authentication, constraints, processing,
request deadlines and pool limits were not weakened.

Both builds completed before provisioning sessions. Real password grants were
paced at least 2.25 seconds apart, outside timing. Administrative email confirmation
does not test mailbox delivery. Migration 0009 was the only pending migration
applied; its new function is unused by the baseline, so both versions share the
same database schema. No cache reset or shared-data load was performed.

## Every measured run

Latency columns are milliseconds. RPS describes that run, including any failures;
it is not an independently established maximum system capacity.

| Source | Profile | VUs / requests | Result | HTTP errors | RPS | p50 | p95 | p99 | Seconds |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | Smoke | 1 / 3 | Passed | 0% | 1.6233 | 597.398 | 657.771 | 663.138 | 1.8481 |
| Baseline | Sequential | 1 / 100 | Passed | 0% | 1.6789 | 565.721 | 665.462 | 927.663 | 59.5625 |
| Baseline | Burst | 100 / 100 | Failed, all timed out | 100% | 9.9808 | 9,999.442 | 10,000.516 | 10,000.551 | 10.0192 |
| Optimized | Smoke | 1 / 3 | Passed | 0% | 3.4395 | 281.593 | 301.948 | 303.757 | 0.8722 |
| Optimized | Sequential | 1 / 100 | Passed | 0% | 4.0911 | 241.137 | 272.640 | 306.339 | 24.4433 |
| Optimized | Burst | 100 / 100 | Passed | 0% | 21.8271 | 3,970.889 | 4,510.018 | 4,534.258 | 4.5815 |

All 406 approved timed requests and six owner-read canaries were consumed across
six launches. Five runs passed every runner check; the baseline burst remains
failed with its original exit code 99. The optimized app returned 203 successful
new joins across its three runs, with zero HTTP/application errors and duplicate
responses. There were no extra retry/replacement runs.

The baseline burst had zero successful HTTP joins, although its immediate snapshot
already contained 35 entries. After outstanding SQL drained, 100 unique FIFO entries
and one active offer remained. Both post-drain lock-waiter and blocked-backend counts
were zero before switching apps. A timeout did not imply rollback: these later
commits are not counted as successful HTTP throughput.

## Before/after interpretation

The sequential batches each completed 100 fresh joins with zero errors. Formula:
`(1 - optimized / baseline) × 100` for latency reduction.

| Sequential comparison | Observed change |
| --- | ---: |
| p50 | 565.72125 → 241.13705 ms; 57.38% lower |
| p95 | 665.46229 → 272.64025 ms; **59.03% lower** |
| p99 | 927.663229 → 306.33894 ms; 66.98% lower |
| Request rate in the single-VU batch | 1.678909 → 4.091106 requests/s; **2.44×** |

Burst comparison: zero of 100 baseline requests succeeded within the ten-second
deadline; all 100 optimized requests succeeded, with p95 4,510.018 ms. The baseline
latencies are censored by timeout, so no percentage burst-latency improvement or
ratio of successful throughput is claimed. Optimized 21.83 RPS lasted 4.581 seconds;
it does not establish a sustainable rate or 1,000 joins/minute.

Baseline ran first, then optimized; caches, network variation, provider activity,
dead tuples and order effects were not isolated. Each version received the same
three-request smoke before the measured sequential/burst profiles. One repetition
per profile is directional evidence with no confidence interval. Repeat controlled
workloads before broader performance promises.

## Correctness, contention and resource evidence

All before/after, post-drain and **43 sampled inventory checks** satisfied capacity,
unique visitor/number, FIFO, counter, claim linkage and deadline invariants. Every
run ultimately held one active offer against capacity one and zero claims. No
duplicate membership, invalid claim or deadlock-counter increase was observed.
This pilot did not exercise new claim creation; its correctness evidence supplements
the previously passing 46-case PostgreSQL and 24-case browser suites.

The baseline burst sampled up to four lock waiters/blocked backends; optimized
samples observed zero. Sparse samples do not prove zero waiting between observations.
Per-run JSON records app/generator working-set peaks, private memory and sampled
cumulative CPU deltas. The sampled app burst working sets were 157,396,992 bytes
baseline and 159,784,960 bytes optimized. No memory-efficiency improvement is claimed.
Single-sample CPU deltas remain null. Baseline work continued after timeout, so its
short sampled CPU window is not a complete cost comparison. Hosted database CPU,
database memory and network RTT were unavailable; observers add overhead.

## Dependency findings and cleanup

Pinned builds reported 23 dependency findings (11 moderate / 12 high) in the full
npm install audit. A separate runtime-only audit reported one moderate Next.js
finding and zero high/critical findings, covering
[root-param cache disclosure](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h) and
[nested cache metadata disclosure](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8).
No dependency, lockfile or security check was changed to influence the comparison.
These findings superseded the historical October audit for deployment planning.
After measurement, the local required build stopped on the security advisory; a
separate [reviewed 16.4.5 patch](SECURITY_UPDATE_2026_11.md) resolved the runtime
findings and passed full validation. Twenty-two development-tool findings remain.
The fixed runtime has not been rebenchmarked under this consumed approval.

Scoped cleanup removed all 101 test accounts and all six launches. Independent
read-only verification returned zero users, drops, entries, offers and claims;
ten migrations remain and Cron is absent. Both owned servers were stopped. The
ledger recorded **505 fixture Auth HTTP attempts**, below the approved 1,001;
preflight/settings checks and the six app canaries are separate from that ledger.
Development configuration, data and Cron remained excluded.

Next: review remaining development-tool findings, repeat the controlled comparison
on the patched runtime, then obtain a separate bounded approval for the 1,001-identity sustained
1,000-joins/minute test. This pilot alone does not complete Day 5 or prove public
high-traffic readiness.
