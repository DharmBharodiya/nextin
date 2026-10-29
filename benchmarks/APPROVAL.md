# Isolated baseline — approved 2026-10-29

The user explicitly approved this bounded isolated baseline on 2026-10-29. The
corrected benchmark-only API hostname passed fresh verified-TLS preflight and the
nine reviewed migrations were applied. Development data remains excluded.

Target: the new empty Supabase project in ignored `.env.benchmark.local`, separate
from development, with fingerprint
`684b7a15088d651412e101e61b8caddcf262623cb66cb2a894c8e1ad92e7f1ce`.
App: a separate production build on `http://localhost:3200`, from a committed,
CI-passing revision. Initial read-only verification passed verified TLS/hostname, email
confirmation, PostgreSQL 17.11/READ COMMITTED, zero users/drops and no Cron.

## Approved setup

- Apply the existing nine reviewed migrations, without editing them. They create
  launches, queues, offers/claims, owner/visitor RLS and client-write restrictions,
  FIFO/expiry/claim functions, immutable proofs, capacity locks/constraints and the
  READ COMMITTED guard. No reset, truncate, Auth-table rebuild or Cron installation.
  Reviewed migration-set SHA-256:
  `cf7c7a380c39a452b1d599567936fb381edf440182cee21cbfcb6fefe8d6f3ea`.
- Create at most 1,001 run-tagged confirmed test accounts (one owner plus 1,000
  visitors) through Supabase Admin in this project only. These are real test
  sessions with administrative email confirmation, not a mailbox-delivery test.
  Password sign-ins are paced at least 2.25 seconds apart, outside timing.
- Permit at most 8,008 Auth setup/verification/cleanup requests, including resumes
  and session renewal. Stop on provider limits/errors; do not relax Auth limits.
- Create at most 13 scoped launches: one three-join smoke and two repetitions of
  each of the six profiles below. A failed attempt consumes its slot. No unbounded
  retry loop or automatic extra optimization workload is authorized.
- The user subsequently approved exactly one replacement smoke after the initial
  three requests failed at the local IPv4/IPv6 connection boundary. This raises
  the total to 14 launch slots, 4,006 timed requests and 14 canaries. The failed
  attempt remains recorded; all other profile/account/Auth budgets are unchanged.
- Keep Cron disabled for every repetition; use the existing server processing
  paths. Do not change the original development project's data, settings or Cron.
- Clean up only recorded launches and scope-verified test accounts after evidence
  collection. No unrelated data deletion or table reset.

## Bounded application traffic

| Profile | Budget per repetition |
| --- | --- |
| Sequential | 100 fresh joins, one VU, maximum 3m + 10s grace. |
| Sustained | 1,000 fresh joins at 1,000/min for 1m; 50 preallocated/max 100 VUs; 10s grace. |
| Burst | 100 fresh joins, 100 VUs, maximum 1m + 10s grace. |
| Admission | Seed 1,000 waiting entries; 100 existing publish/resume requests, ten owner VUs; max 2m + 10s grace. |
| Claim retries | One real offer; 100 requests from twenty recipient VUs; max 1m + 10s grace. Require one new claim and 99 stable retries. |
| Polling | 100 saved visitors, 600 requests, ten-second sleeps; max 90s + 10s grace. |

The original two repetitions total 4,000 timed application requests plus the
three-request smoke. The separately approved replacement adds three requests,
for a total ceiling of 4,006. Allow one owner/fixture canary per run (14 at most,
outside measurement). Fresh launches isolate repetitions; fresh joins never reuse a
visitor/drop pair. No account creation/sign-in is included in throughput timing.

The maximum planned dataset including the replacement is 4,608 queue entries across 14 launches over
the whole baseline. Each run is verified and its launch cleaned before the next
fixture; accounts remain for reuse. All offers use the same 600-second TTL. Fresh
join drops have capacity one; admission has 1,000; claim retries have one; polling
has capacity 66 with 33 confirmed, 33 offered and 34 waiting visitors. These are
fixture plans, not results. Cleanup retains run budgets and immutable evidence.

Stop on authorization failure, a mismatched target/build, foreign records, stale
sessions, any invariant violation, or configured error thresholds. Record failed
and dropped iterations honestly. k6 abort does not prove outstanding SQL was
cancelled; retain evidence and verify consistent state before cleanup/recovery.

Capture raw k6 summaries, scoped inventory, database counter/lock samples and app/
generator resources where measurable. Hosted database CPU/memory remains unavailable
without provider metrics. A local app/generator sharing Windows is a documented
limitation. No optimization or improvement percentage is claimed before measurement.

The actual user confirmation, expiry and these bounds are recorded in ignored
`.benchmarks/approval.json`; setup/runner commands require that record. All 1,001
scoped accounts were created. Session renewal stays within the original Auth
request budget. The first failed smoke created zero queue entries; retain its
evidence separately from successful measurements.

## Execution outcome

Twelve slots were consumed. All six profiles were attempted, but sustained joining
and the simultaneous-join burst overloaded the current implementation. Their
second attempts were not run. Two other attempts failed harness proof/export
verification; their original outcomes and raw evidence are retained. This is a
partial baseline, not an all-green load suite. See the complete
[measured report](../docs/API_BENCHMARKS.md). No extra load or optimization-comparison
budget is implied by unused slots. Scoped cleanup removes only recorded data.
Cleanup is complete and verified: zero benchmark users/drops/entries/offers/claims,
nine migrations intact, no Cron and the owned server stopped. A future optimization
comparison requires a fresh bounded approval rather than reusing failed slots.
