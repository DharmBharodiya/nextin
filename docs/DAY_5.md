# Day 5 — reliability, performance and hardening

## Status update — 2027-01-01

- The branch is still unmerged. Required CI passed on its last reviewed commit,
  `0a3d22be0de2c4a8547f391936ea45a29dde3c77`.
- Test totals at that commit: 198 unit tests in 21 files, 46 PostgreSQL integration
  tests and 24 browser cases. CI skips eight browser cases that need hosted
  credentials; the last complete local browser run was on 2026-11-18.
- Next.js is now 16.5.3, which includes the eight security fixes released in 16.5.2.
  The dependency audit results below are out of date; see the
  [January follow-up](SECURITY_UPDATE_2026_11.md#follow-up--2027-01-01).
- The 1,000 joins/minute target failed on 2026-10-29 and has not been retried since
  joining was rewritten. Statement and lock timeouts are still not configured.

## Merge review handoff — 2026-11-18

The implemented performance-hardening scope is ready for reviewed integration
after the final documentation commit's required CI passes. This does not certify
public high-traffic deployment or completion of every original Day 5 measurement
target. Sections below are a chronological record: older DNS blocks, test counts,
pending work and failed runs describe their checkpoint, not today's final state.

- Reviewed the complete diff against `origin/main`: visitor SSR refresh coverage,
  bounded launch input, atomic FIFO joining, lost-response recovery, guarded k6
  tooling, tests, dependency patches and measurement documentation. No new product
  feature or visual redesign is included. No code blocker remains from this review.
- Benchmark DNS was restored before the approved November 17 pilot. Five of six
  runs passed; the baseline burst's 100 timeouts remain failed. The observed
  sequential p95 reduction was 59.03% on pinned Next.js 16.4.3 revisions. This is
  one controlled batch per profile/source, not sustained 1,000 joins/minute or
  a measurement of the subsequently patched 16.4.5 runtime. See
  [comparison evidence](QUEUE_COMPARISON.md). No new load ran during merge review.
- Fresh local checks passed: lint, TypeScript, 198 unit cases, production build
  and 24 live-provider desktop/mobile browser cases (35.3 seconds, no skips or
  retries). The initial 21/24 browser result and intermediate diagnostic timeouts
  are recorded in the regression correction section below, with the focused fix.
- Correction `5e2c72813469daf71ed4972beebe0aec926b5441` was pushed and its exact
  [CI 44371388334](https://github.com/DharmBharodiya/nextin/actions/runs/44371388334)
  passed, including the required `validate` job, independently verified through
  authenticated API and latest-attempt jobs. PostgreSQL integration runs against
  disposable PostgreSQL 17 in CI; no local PostgreSQL/Docker service is available.
  CI's eight hosted-provider browser skips are covered by the complete local run.
- Environment files, `.certs/` and `.benchmarks/` are ignored and untracked; only
  blank `.env.example` configuration placeholders are tracked. A scan of 498 Git
  history blobs found no configured key/password/connection values, private-key
  material or token-shaped credentials. Sanitized reports were additionally
  checked against private fixture identifiers/cookies and real result artifacts.
- Fresh production-only dependency audit returned zero findings. The last full
  audit retained 22 development-tool findings (10 moderate / 12 high); these remain
  a follow-up rather than a claim of a vulnerability-free dependency tree.

Rollout requires migration `0009_atomic-queue-join.sql` **before** the new server
revision. It adds the restricted atomic join function without changing existing
rows/tables or installing Cron. Development and benchmark application are recorded
below; CI applies all ten sources in its disposable database. Any future hosted
target must run the reviewed migration/status procedure with verified TLS.

Remaining release work: actual production configuration/deployment, hosted Auth
delivery and redirects, public abuse protection, a justified timeout/cancellation
policy, provider resource headroom and dependency-tool review. Sustained-capacity
or patched-runtime comparisons require new isolated approval; measurements are
not a prerequisite to merging the passing, bounded implementation.

There was no existing PR at review time. Recommend **Create a merge commit** to
preserve the incremental history; the user reviews and merges through GitHub.
Do not merge automatically or start participant management. After the user
confirms the merge, fetch, update local main without overwriting work, verify it
equals `origin/main`, confirm a clean tree and exact-main required CI success,
then prepare the next agreed feature branch.

## Prerequisites and scope

Day 4 is merged through PR #4. Local `main` was fast-forwarded without rewriting
history and matches `origin/main` at
`cd7d994cbcf6fe1ac8739de16f0f403d179cf7d1`. The initial working tree was clean.
`feat/performance-hardening` starts at that exact commit.

The latest required validate jobs were independently retrieved using the
authenticated GitHub API (GitHub CLI is not installed):

- Main merge: [38770544932](https://github.com/DharmBharodiya/nextin/actions/runs/38770544932), passed.
- Final Day 4 `a15ffbc04badddebd93a6d3241e77302735d520c`:
  [38691033115](https://github.com/DharmBharodiya/nextin/actions/runs/38691033115), passed.

Read AGENTS, MASTER_SPEC, ARCHITECTURE, DESIGN_SYSTEM and the Day 4 handoff before
reviewing the queue, admission/claim functions, migrations, authorization, owner
mutations, waiting room and existing test coverage. Preserve those invariants and
the approved UI. No API load has been generated. The isolated baseline was later
approved on 2026-10-29. A DNS failure blocked its preflight at first; the baseline
ran later that day, as recorded below.

## Incremental checkpoints

1. Record this source audit, benchmark proposal and environment approval boundary.
2. Cover visitor routes with SSR session refresh and add focused regression tests.
3. Bound launch JSON body reads before allocation/parsing and test resource limits.
4. Implement six reproducible k6 scenarios and target/fixture safety validation.
5. Add scoped fixture verification, contention/resource observation and reporting.
6. After explicit target/workload approval, run baselines and repeat identical
   workloads for any justified optimization. Finish product recovery/a11y/mobile
   checks and record actual results, limitations, commits and CI links here.

Each checkpoint runs relevant checks, reviews its diff, commits conventionally,
pushes immediately and waits for the exact required CI before the next subfeature.
There is no automatic main merge, production load or security/test bypass.

## Reliability audit — source evidence

This is a source/coverage audit, not a new load result or blanket correctness proof.
The Day 4 handoff records 115 unit tests, 36 hosted SQL cases plus three disposable
CI-only cases, 24 local browser cases and actual offline Cron expiry. Its final CI
log recorded all 39 PostgreSQL cases passing. Day 5 reruns are recorded separately.

| Invariant | Existing mechanism and coverage | Audit follow-up |
| --- | --- | --- |
| No overselling | Drop-first row lock; all stored active offers plus claims counted; deferred capacity constraints and insert-time parent locking. Sixteen processor attempts, final-slot and positive reduction tests. | Observe contention and verify persisted inventory throughout approved workloads. |
| Duplicate joins | Unique drop/visitor and drop/number; existing entry checked before increment under lock; rollback restores counter. | Count newly created joins separately from successful retries. |
| Duplicate claims | Unique offer/entry/reference, recipient lookup and existing-claim return under lock. Concurrent claim retries retain one proof. | Require one created claim and identical retry proof; verify database counts. |
| Expiration/claim race | Database wall time after drop lock; entry/offer transition and claim insert atomic. Held-lock expiry race and close/claim tests. | Test boundary timing with real transactions, without browser clock authority. |
| Durable confirmations | Immutable claim and terminal offer data; expiry/close preserve confirmations; authorized retries survive launch end. | Verify proof/count persistence after requests and worker retries. |
| Failed transactions | Shared SQL functions atomic; deferred failures roll back; join commits separately and remains recoverable after processing failure. | Preserve explicit transaction boundaries and audit rollback tests. |
| Repeated/overlapping Cron | Shared locked processor; multi-drop UUID lock order; bounded tick atomic; scoped interruption/retry test. | Verify overlapping ticks/HTTP activity and backlog; report schedule delays. |
| Capacity reuse | Expired offers transitioned before new allocation; next waiting entry chosen by immutable number; expired entries terminal. | Assert no repeated front-of-queue allocation or reversed claims. |
| Visitor privacy | Server getUser requires confirmed nonanonymous identity; owned-entry/offer filters, private no-store responses, RLS and revoked writes/function execution. | Missing SSR proxy coverage for visitor paths must be fixed. |
| Owner authorization | Every domain query/mutation binds verified owner; parent lock also covers edit/publish/pause/close; capacity conflicts are 409. | Keep other-owner 404 and origin/input-injection coverage. |
| Launch state changes | Pause preserves valid offers; close expires active offers; edits reject occupied-capacity reductions; resume processes waiting entries. | Preserve real transaction and browser coverage. |

READ COMMITTED is a correctness requirement, enforced by migration 0008. Do not
remove the parent lock, capacity trigger or identity verification to improve speed.
Previously applied migrations must not be edited.

## Concrete hardening findings

- `src/proxy.ts` refreshes dashboard/auth/drop API sessions but omits waiting-room,
  queue and offer paths. Server Components cannot persist refreshed cookies. Add
  visitor-specific proxy coverage while keeping public launch/PNG routes public,
  domain getUser checks authoritative and refreshed responses private/no-store.
- `readLaunchJSON` calls request.text() before checking a 16,000-character limit.
  An oversized stream is already buffered when rejected. Bound bytes while reading,
  cancel excessive input, reject malformed encoding/JSON safely, and retain normal
  launch validation and origin/ownership checks.
- Statement/lock wait bounds are not configured explicitly. A client abort does
  not itself establish SQL cancellation. Investigate actual transaction timings and
  recovery before choosing production timeout values.

## Proposed benchmark environment (approved 2026-10-29)

Preferred topology: a new, benchmark-only Supabase project, separate from the
project in ignored `.env.local`, and a separate production-mode Next.js instance
on `http://localhost:3200`. Existing development/production data is excluded.
Docker and k6 are not currently on PATH. A local Supabase Docker stack is an
alternative if the user chooses to provision it.

Before any seed/load operation, record and explicitly approve the actual app
origin, Supabase project identity/database, fixture budget, allowed account
provisioning/cleanup, scenario limits and stop conditions. Credentials belong only
in an ignored benchmark environment file, never chat, logs or reports. Confirm
provider quotas and authentication provisioning limits before fixture creation.
Use real confirmed test sessions through the existing SSR mechanism; no auth stub,
privileged browser credential or benchmark-only production endpoint is introduced.

Preparation/authentication runs outside timing. Every fresh join uses a distinct
verified visitor/drop pair; duplicate retries cannot masquerade as throughput.
The revised proposal needs 1,000 distinct prepared visitor sessions plus an
organizer, with fresh uniquely scoped launches per run. Exact provisioning and
workload budgets remain subject to target approval. Cron state, TTL, capacities,
pool size, app build and dataset must be recorded and held constant for comparisons.
All cleanup binds only run-created identifiers; no database reset/truncate.

| Scenario | Initial bounded proposal | Evidence |
| --- | --- | --- |
| Sequential joins | One VU, 100 fresh joins, maximum three minutes. | Server-assigned order, 201 count, latency and persisted entries. |
| Sustained joins | 1,000 iterations/minute for one minute; 50 preallocated, maximum 100 VUs; one new join per iteration. | Achieved unique joins/minute, dropped iterations, RPS, latency and errors. |
| Burst joins | 100 VUs, one distinct join each, maximum one minute. | Hot-drop lock contention, unique positions and no overselling. |
| Concurrent admission | Ten organizer VUs call the existing idempotent publish/resume path against seeded waiting entries; bounded request/iteration budget. | Actual offers created per elapsed time from database deltas, separately from HTTP throughput. |
| Claim retries | Twenty VUs retry one valid recipient offer with a fixed request budget. | One created claim, identical proof on retries, no duplicates/overselling. |
| Status polling | 100 existing visitors for one minute, ten-second polling interval. | GET latency/errors and persistence across waiting/offered/confirmed cohorts. |

Run a small smoke first after approval, then one scenario at a time. Fresh fixtures
are mandatory between repetitions. Baseline/optimized runs use the same hardware,
build mode, provider settings, fixtures, seed policy, load schedule, concurrency,
duration, Cron state and instrumentation. Repeat each measured workload and retain
raw summaries; results from different environments are not comparable.

The sustained profile uses k6's [constant-arrival-rate executor](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/).
Insufficient VUs/dropped iterations mean the requested rate was not achieved; a
configured 1,000/minute target is never reported as measured throughput by itself.

## Measurement and optimization policy

Record RPS, p50/p95/p99 request latency, HTTP and application error rates, successful
new joins vs retries, actual admission throughput and persisted correctness checks.
Use operation tags without participant IDs, cookies, tokens or full sensitive URLs.
Disable request/response dumps; fixture/session files and raw private artifacts stay
ignored. Preserve failures and diagnostics without leaking credentials.

Sample scoped database activity/wait events and blockers; capture counter deltas
and supported query statistics without resetting global counters. Use safe SELECT
EXPLAIN/BUFFERS measurements only on the approved isolated dataset. Relevant views
are documented by [PostgreSQL monitoring](https://www.postgresql.org/docs/17/monitoring.html).
Hosted database CPU/memory is reported only if observable through authorized
provider metrics. Measure app process CPU/RSS and generator resource use separately
where possible; a shared Windows host adds measurement interference that must be
reported. Mark unavailable measurements as unavailable.

Hypotheses to measure: hot-drop serialization, five-connection pool saturation,
join/status database round trips, repeated counts/constraint triggers, waiting-ahead
query plans, owner aggregate indexes and every status GET invoking processing.
These are candidates, not established bottlenecks. No index, cache, pool-size or
polling optimization is justified until an equivalent baseline comparison exists.
Never cache private identity/proofs across visitors or weaken constraints/authorization.

Product checks retain server-authoritative countdown/expiry, failed-response retry,
offline/reconnection, session-expiry privacy, keyboard/a11y and desktop/mobile/320px
coverage using the existing approved design. No redesign is planned.

## Results at the audit checkpoint

This table predates the measurements. See [the October baseline](API_BENCHMARKS.md)
and [the November comparison](QUEUE_COMPARISON.md) for what was run afterwards.

| Work | Status |
| --- | --- |
| Merge/main/Day 4 required CI | Independently verified passing; local main equals origin/main. |
| Source and coverage audit | Completed; findings above are not performance measurements. |
| Day 5 local baseline | Lint, TypeScript, 115 unit tests and production build passed; no hosted database fixtures or benchmarks executed. |
| Audit/proposal checkpoint CI | `d4556042c3a19949c8c23fde99d71ee2788c6241`, [38776516480](https://github.com/DharmBharodiya/nextin/actions/runs/38776516480): required validate passed, independently verified via authenticated API. |
| Benchmark target and load authorization | Isolated baseline approved on 2026-10-29; preflight was blocked by ENOTFOUND at this checkpoint. |
| API/k6 workloads / actual measurements | Not run at this checkpoint; no API throughput/tail-latency numbers. Six homepage lab audits are recorded in [the October metrics](metrics/2026-10-29.json). |
| Optimizations / before-after comparison | None at this checkpoint. |

Production hosting, provider delivery limits, public rate
limiting/abuse protection, timeout policy and measurable resource headroom remain
deployment risks to assess; this document does not claim deployment readiness.

## Visitor refresh checkpoint

The proxy matcher now includes the waiting-room page, exact private queue route
and private offer routes. Public launch pages/images, aggregate queue stats and
assets remain outside the matcher. This restores cookie persistence before a
visitor Server Component renders; domains continue to call getUser and require
confirmed identity. No identity check, private cache policy or PKCE flow changed.
Regression tests execute Next's installed matcher utility and assert refreshed
request/response cookies and private cache headers on visitor paths. Source evidence
is also present in the installed Supabase SSR client's middleware cookie contract.
No load or hosted fixture provisioning was required for this correction.

Local validation passed lint, TypeScript, all 66 focused auth/queue/claim unit
cases and the production build. Existing authorization and cookie/header tests
remain intact. Required exact-commit CI is reported after push.

Visitor refresh commit `fd095ed40798aef67a35adb3b5361cd2de52879c` passed
[38783185334](https://github.com/DharmBharodiya/nextin/actions/runs/38783185334),
independently verified before the next checkpoint.

## Bounded launch JSON checkpoint

Launch bodies now enforce 16,000 actual UTF-8 bytes while reading, cancel excessive
streams before retaining the full body, decode valid multibyte boundaries and reject
malformed encoding/JSON or transport errors with safe 400 messages. Declared content
length is not trusted. The maximum valid launch fields still fit within this bound;
Zod field rules, verified ownership and mutation-Origin checks are unchanged.
Focused tests exercise early cancellation, byte/character differences, exact limits,
malformed input, failed streams, lock release and private sanitized errors.

Local lint, TypeScript, production build and all 143 unit tests passed. An earlier
unit-test process exited without a diagnostic; the verbose full rerun passed all
15 files. That unsuccessful invocation is not counted as a passing check.

Bounded JSON commit `c5572dd23f314f603a3011bd56b4d47831e98787` passed
[38840031107](https://github.com/DharmBharodiya/nextin/actions/runs/38840031107),
independently verified through the authenticated API.

## Isolated target preflight checkpoint

`benchmarks/config.mjs` has no development credential fallback. It pins the separate
local app origin, validates hosted project/database agreement, rejects the development
project, separates public/provisioning keys and requires a verified CA. The read-only
preflight reports migration checksums, data counts, Auth confirmation and Cron state
without dumping credentials. Configuration and shared-project rejection have offline
regression tests. Creating fixtures, applying migrations and generating load remain
separate approval boundaries.

The user confirmed the isolated project's configuration is ready. Initial read-only
preflight passed CA validation, Auth connectivity and mandatory email confirmation,
then PostgreSQL rejected authentication (`28P01`). No database metadata, migration,
fixture or load operation succeeded. Requested a corrected benchmark-only session
pooler URL; connectivity was unverified at that point. Local lint, types and all 13 focused
configuration tests passed.

The corrected connection passed read-only preflight: PostgreSQL 17.11, READ
COMMITTED, verified certificate/hostname, required email confirmation, zero users,
zero drops, nine pending migrations, no installed Cron or active jobs. Target
fingerprint is `684b7a15088d651412e101e61b8caddcf262623cb66cb2a894c8e1ad92e7f1ce`.
No setup/load authorization is inferred from this successful connection.

Target safeguard commit `752118a816cb531567aaa15db158d21538f4da2a` passed
[38846969694](https://github.com/DharmBharodiya/nextin/actions/runs/38846969694),
independently verified through the authenticated API before workload implementation.

## Workload definition checkpoint

The six bounded k6 profiles plus a three-join smoke are implemented. Fixture guards
require real, distinct, sufficiently long-lived SSR sessions and the matching
approved target. Fresh joins count 201 separately from retries; sustained dropped
iterations fail the target-rate check. Proof metrics contain hashes, not claim
references. Session artifacts use ignored `.benchmarks/`, outside CI uploads.

The concrete sustained proposal is now one minute, 1,000 distinct visitors on one
drop, 50 preallocated/max 100 VUs. The initial two-minute proposal would require
2,000 paced password sign-ins and risk early session expiry. This smaller bounded
baseline keeps the requested arrival rate without relaxing provider security;
repetitions use fresh drops with identical controls. Approval was pending at this
checkpoint.

Local lint, TypeScript and 24 focused benchmark tests passed. Official k6 v2.3.0
Windows binary was SHA-256 verified and all seven profiles passed traffic-free
inspection. CI adds the same inspection with the checksum-pinned Linux binary;
no hosted secrets or application load are needed in CI. Inspect requires explicit
`--env` flags; the initial shell-variable invocation failed safely before execution
and was corrected. No k6 load test has run.
The full local unit suite also passed: 167 tests across 17 files.

Workload commit `7f0bc9b1c038ed90de2792ca147fb36bdc96e2f7` passed
[38847812146](https://github.com/DharmBharodiya/nextin/actions/runs/38847812146),
independently verified via API. The new offline k6 CI step passed alongside existing
SQL/build/browser validation.

## Scoped fixture and observation checkpoint

Fixture seeding is atomic and uses existing SQL constraints/transitions: paused
waiting entries for admission, one real unclaimed offer for retries, and distinct
waiting/offered/confirmed polling cohorts. Cleanup requires recorded ID, owner and
exact benchmark slug. It never resets/truncates or fabricates hosted Auth identities.
Disposable CI tests exercise three small real-PostgreSQL cohorts and scoped cleanup;
they do not generate application load or touch the benchmark project.

Read-only observation checks stored active-plus-claimed capacity, unique membership,
number/counter consistency, claim/offer/entry coherence, deadlines and FIFO. Separate
samples record database-wide counters and lock/blocker counts without query text,
participant identifiers, stats resets or provider changes. Such samples are evidence
at sampled instants, not a continuous proof or hosted CPU measurement.

Local lint, TypeScript, syntax checks and all 26 focused benchmark unit cases
passed. The three new real-PostgreSQL fixture cases were left to the required CI run
(passed, below); they were not run against the hosted target.

Fixture/observation commit `12c40ef4be93e35c0574d6fa5e2c3105e8a8cd4b` passed
[38848547572](https://github.com/DharmBharodiya/nextin/actions/runs/38848547572),
independently verified through the authenticated API. All three new PostgreSQL
fixture cases ran in disposable CI; hosted setup remains untouched.

## Approval-gated setup checkpoint

Setup commands require explicit, unexpired approval for the matching target and
reviewed migration digest, with hard account/run/Auth-request budgets and disabled
Cron. Planned test IDs are saved before external creation; existing users must
match server-owned scope metadata. Admin credentials stay in the setup process.
Real password grants produce SSR cookies outside measurement and are paced at least
2.25 seconds apart. Cleanup uses recorded launch scopes and verified test users.
Private registries/session/password files are ignored and excluded from CI uploads.

The proposed bounded baseline and nine-migration explanation are reviewable in
[benchmarks/APPROVAL.md](../benchmarks/APPROVAL.md). No approval record has been
created. A negative invocation confirmed setup refuses to proceed without one;
it returned the expected nonzero status before any network/database operation.

Local lint, TypeScript, setup syntax, 29 focused benchmark cases and traffic-free
claim-scenario inspection passed. Hosted Admin provisioning/resume/cleanup is not
claimed as tested yet; it requires the explicit approved setup and real target.

Setup checkpoint `85025efcf71a1e4c20161117a42b3b594bfed0eb` passed
[38849135366](https://github.com/DharmBharodiya/nextin/actions/runs/38849135366),
independently verified via authenticated API.

## Separate production-app checkpoint

The benchmark app launcher uses a clean detached checkout with no local environment
files. Its production build receives public Auth settings only; runtime gets the
separate verified database configuration, never Admin credentials. Child environments
exclude ordinary development secrets and insecure/debug overrides. Manifests record
the actual built app SHA rather than the moving documentation/tooling HEAD.
No benchmark app has been started, no setup record created and no load generated.

Local lint, TypeScript, syntax checks and 15 focused control/workload tests passed.
The missing-approval build invocation failed as expected before checkout, install
or network. Building/serving the isolated app needed explicit approval first.

App-isolation commit `dd7624776d4985023da434ced0928a8a81129cef` passed
[38849817854](https://github.com/DharmBharodiya/nextin/actions/runs/38849817854),
independently verified through the authenticated API.

## Guarded measurement checkpoint

The runner consumes prepared runs once, verifies app/target identity with one
owner-read canary, rejects foreign records or changed isolation/Cron, and launches
only pinned k6 with a clean environment/configuration. Timed requests exclude setup
and canaries. It retains private raw summaries/points plus scoped inventory and
database contention/counter samples every 2.5 seconds. Windows process CPU seconds,
working set and private memory are sampled where available; hosted DB CPU/memory
is explicitly unavailable. Observer and local-generator interference are limitations.

Success requires exact fresh membership/offer/claim results, actual latency/error
metrics, no dropped sustained iterations, and 100 identical claim-proof digests with
one durable claim. Missing measurements cannot become invented zeros. Failure,
deadline or invariant errors stop load and retain evidence without automatic retries
or deletion. No runner workload had executed at this checkpoint.

Local lint, TypeScript, all 177 unit tests (20 files), runner syntax, the expected
missing-approval rejection and the production build passed. No benchmark target
migration, fixture, app startup or load had run at this checkpoint. Offline tests
do not establish performance.

## Pushed checkpoint history

All rows use `feat/performance-hardening`. Each SHA was pushed and its exact push
run/latest required validate job independently verified through authenticated API
before the next subfeature. No required CI run had failed up to this checkpoint;
a later failure, on `71e1476`, is recorded in the November 16 section.

| Checkpoint | Full commit SHA | Required CI |
| --- | --- | --- |
| Audit and proposal | `d4556042c3a19949c8c23fde99d71ee2788c6241` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38776516480) |
| Visitor SSR refresh | `fd095ed40798aef67a35adb3b5361cd2de52879c` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38783185334) |
| Bounded launch bodies | `c5572dd23f314f603a3011bd56b4d47831e98787` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38840031107) |
| Separate target preflight | `752118a816cb531567aaa15db158d21538f4da2a` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38846969694) |
| Bounded k6 profiles | `7f0bc9b1c038ed90de2792ca147fb36bdc96e2f7` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38847812146) |
| Scoped fixtures and invariants | `12c40ef4be93e35c0574d6fa5e2c3105e8a8cd4b` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38848547572) |
| Approval-gated setup | `85025efcf71a1e4c20161117a42b3b594bfed0eb` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38849135366) |
| Isolated production app | `dd7624776d4985023da434ced0928a8a81129cef` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38849817854) |
| Guarded measurement runner | `52df57988dfa447ab0511193cc272833c2440226` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38850760951) |
| Fresh repetition cleanup / live regressions | `44816f2ec1d0ec294f1875390c112ea5c9f237b6` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38851457531) |

Later checkpoints are recorded in the sections that follow. This feature branch has not been merged into main.

## Product and integration verification

All 24 existing desktop/mobile Playwright cases passed in the final local run,
including real confirmed-account sign-in/logout, launch create/edit/publish/share,
private draft visibility, verified joining, offline recovery, claims/retries,
expiry, owner inventory and safe pause/close/capacity edits. Existing axe and 320px
checks passed. Desktop offer, narrow mobile expiry and organizer screenshots were
visually reviewed; approved typography/layout/colors remain unchanged.

The first browser invocation was 14 passed/10 failed: development `.env.local`
was missing `DATABASE_SSL_CA_PATH`. The existing valid original CA restored full
verified TLS/hostname connectivity. The user restored that setting; a fresh
read-only check without override passed. The full 24-case rerun used that same
original CA through a temporary process setting. Neither TLS nor assertions were
weakened, and the initial failed run is not counted as passing. Cleanup remained
limited to test-created development launches; no live Auth users were created.

Benchmark setup remains untouched. A separate launch-only cleanup command allows
fresh datasets between repetitions without reprovisioning accounts or resetting
run budgets. It refuses active workloads; full cleanup additionally verifies Auth
scope. No global vacuum, table reset or counter reset is performed. Provider cache,
autovacuum and shared Windows resource variation remain measurement limitations.

At this checkpoint no Day 5 migrations had been added (0009 came on November 16),
the existing nine were pending only in the new benchmark project, and nothing had
been measured. Approve the exact proposal before those operations;
the original development environment is excluded from benchmark traffic.

| Validation | Actual result |
| --- | --- |
| ESLint, TypeScript, production build | Passed locally and in required CI. |
| Full unit suite | 178 passed across 20 files after the per-profile budget regression. |
| Real PostgreSQL CI | Existing transaction/concurrency/authorization suite and three added fixture cases passed. |
| Live desktop/mobile Playwright | 24 passed in the final rerun; initial 14/10 failure retained above. |
| Accessibility and responsive review | Existing axe, keyboard/reduced-motion and 320px checks passed; screenshots reviewed. |
| k6 offline inspection | Seven bounded profiles parsed with checksum-verified v2.3.0; no traffic. |
| Benchmark project | Initial read-only preflight verified TLS/hostname, empty separate project, nine pending migrations and disabled Cron; a later preflight failed DNS. |
| Actual API load / optimization comparison | Approved but blocked by DNS at this checkpoint; both ran later. |

## Per-profile budget review

Final source review found the total 13-run ceiling alone did not enforce the
proposed mix. Setup and execution now also enforce one smoke and at most two
attempts per other profile; failed and cleaned records continue consuming both
limits. Tests reject extra sustained runs despite remaining total slots, preserving
the proposed 4,003 timed-request ceiling and 13 canaries. No traffic was generated
while finding or correcting this tooling gap.

Local lint, TypeScript, syntax checks and all 178 unit tests passed for this
correction. The prior full production build and 24 live browser cases remain
valid; this checkpoint changes only benchmark controls/tests and documentation.

## Resumed measurement pass — 2026-10-29

Per-profile budget commit `65c819e8a96f889e020d3e6d14763d4a81988894` was pushed
and its exact required validate job passed in
[40919297793](https://github.com/DharmBharodiya/nextin/actions/runs/40919297793),
independently verified through authenticated API before new changes.

The user explicitly approved the isolated baseline in `benchmarks/APPROVAL.md`.
The benchmark hostname currently returns ENOTFOUND through both system and public
DNS; no target setup or load has started. Development verified TLS still passes.
Fresh local unit tests again passed all 178 cases with no skips.

Security audit found one critical Next.js dependency finding and four moderate
development-tool findings. Next's initial build interruption was an advisory reminder;
the unchanged retry compiled with the warning retained. Updated Next.js and its
matching ESLint configuration from 16.4.0 to compatible 16.4.3 before measurement.
The [upstream Cache Components advisory](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr)
and [image optimization advisory](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw)
identify affected 16.4.0 releases and patched versions. No check, feature or security
setting was disabled. Fresh production-only npm audit reports zero findings;
the full audit retains four moderate findings in Drizzle Kit's development-only
esbuild dependency chain. A forced breaking downgrade was not applied.

Security-patch local validation passed lint, TypeScript, production build, all
178 unit tests across 20 files and all 24 live Playwright cases across desktop/
mobile Chromium (zero skipped, unexpected or flaky cases). Existing development
fixtures were cleaned by their test scopes. No test or security check was disabled.

Security patch `4bacd2c52b5914b4840fcc03e2d02e30f63e57c0` passed exact required CI
[40922075150](https://github.com/DharmBharodiya/nextin/actions/runs/40922075150),
independently verified through API and latest-attempt job logs. Logs confirm all
178 unit and 42 real PostgreSQL cases passed; CI browser results were 16 passed /
8 provider-dependent skipped, while the complete local browser suite passed 24.

The resumed run produced
[sanitized measurements](metrics/2026-10-29.json): 244 combined passing test cases
counting each suite once, plus six actual sequential Lighthouse lab audits. Median
homepage Performance was 94 mobile and 100 desktop; Accessibility, Best Practices
and SEO were 100 in every run, with CLS zero. These local homepage measurements
are separate from API load and do not establish production capacity or field data.
The owned audit server was stopped afterward. Raw reports stay private/ignored.

The isolated baseline is explicitly approved and its private bounded approval
record exists, but at this checkpoint preflight still failed with ENOTFOUND, so no
benchmark migrations, Auth fixtures or timed API traffic had run. The next section
records the baseline that followed.

## Isolated baseline execution

The corrected canonical benchmark URL passed fresh preflight with the original
approved target fingerprint: verified certificate/hostname, confirmed-email Auth,
PostgreSQL 17.11/READ COMMITTED, zero users/drops and no Cron. Applied all nine
reviewed migration sources to that isolated project; no new migration or Cron job
was added. Real scoped Auth/session preparation is running under the approved budget.

Creating the detached app checkout exposed a tooling-boundary issue: root lint and
TypeScript could scan duplicate generated checkout sources. Both now exclude only
ignored `.benchmarks/`, retaining checks for actual application, tests and tracked
`benchmarks/` tooling. The measured app revision is recorded independently of this
tooling correction; no engine, authorization, test assertion or security rule changed.

The isolated app build passed at measured revision
`3e272b1e56110fc28b6440f9025f6ad9c18fc3c5`. Root lint, TypeScript and all 35
focused benchmark cases passed with the generated checkout present.

All 1,001 real sessions were prepared in 3,003 Auth requests. The first three-request
smoke failed with connection refusal: the Node canary connected to IPv6 localhost,
while k6 selected IPv4. No join/offer/claim was created, and inventory remained
consistent. The failed run is retained and consumes its slot. The runner now pins
localhost to the same Node-resolved loopback address via k6's hosts configuration,
preserving the canonical Host/Origin and rejecting nonloopback addresses.
A separately approved replacement smoke can add at most one smoke slot; other
profile budgets are unchanged. No replacement is inferred from a failed run.

The user explicitly approved the replacement smoke and continuation. The private
approval now permits 14 total slots, with exactly one additional smoke/canary;
the original failed attempt remains recorded. During the pause, the owned server
exited and early fixture sessions expired. Verified the recorded PID no longer
existed before repairing private server state and restarting the same pinned
production build. Session renewal uses the existing paced provisioner and the
original 8,008-request Auth budget; it is excluded from benchmark measurements.
Fresh local unit execution passed all 180 cases across 20 files, including the
two loopback/approval regression tests added after the earlier 178-case report.

Renewal stopped on a provider 429 before replacement smoke. Root cause: loading
expired cookies into a fresh SSR client triggered an implicit initialization
refresh before its explicit password grant, exceeding the intended token pacing.
Renewal now starts with an empty cookie jar. The provisioner counts every actual
SDK HTTP attempt through its fetch boundary, including internal requests, rather
than only counting high-level SDK operations. Added offline regression tests for
the finite HTTP budget and a single password grant without an implicit refresh.
Provider limits are unchanged. The old high-level counter reached 3,093; reserve
500 additional budget units conservatively for its uninstrumented internal
requests (not a measured request count). Subsequent HTTP attempts are counted
individually within the original 8,008 limit, including scoped cleanup.

A fresh full browser run passed 23 cases and failed the mobile admission case:
the five-second offer-heading assertion started before awaiting its real join
response. The UI's request deadline is eight seconds. The test now waits for that
specific POST, asserts HTTP 201, a newly saved membership and actual offered
status, then retains the existing five-second heading assertion. No application
timeout, server behavior, security check or existing assertion was weakened.
The focused mobile journey passed with those additional response assertions;
the subsequent complete desktop/mobile regression run passed all 24 cases in
46.9 seconds, with zero skipped or flaky cases. Scoped browser fixtures were
cleaned. Fresh lint, TypeScript, 182 unit cases and production build also passed.

Session-renewal fix `7591d0d9f4b2963744994bc2312f4f4220626581` was pushed on
`feat/performance-hardening`; required `validate` passed in
[40953485839](https://github.com/DharmBharodiya/nextin/actions/runs/40953485839),
independently verified via authenticated API and latest-attempt job results.
Its logs confirm 42 PostgreSQL cases passed with zero failures/skips.

Replacement smoke passed three fresh joins with no errors. The first sequential
run passed 100 fresh joins in 45.289 seconds (2.208 requests/s), p50 448.757 ms,
p95 502.169 ms and p99 527.055 ms. The sustained target failed and stopped at
11.198 seconds: 19 completed HTTP requests, 14 timeouts, 79 dropped iterations,
and only five successful HTTP joins. Database samples observed up to four lock
waiters. Its post-run snapshot contained 60 entries; a separately retained,
stable post-drain snapshot contained 106 unique FIFO entries, one active offer
against capacity one, zero claims and zero invariant violations. Aborted HTTP
requests can still commit; the larger persisted count is not successful HTTP
throughput. The 1,000/minute target was not achieved. Source inspection identifies
multiple database round trips while holding the drop lock as a likely bottleneck;
no optimization or improvement percentage has been measured.

The first claim workload returned 100 successful responses in 2.169 seconds:
one new claim and 99 retries, with one persisted claim and no overselling. Its
proof-verification gate failed with four hashes. Its JSON-object hash is
property-order-sensitive; this is a suspected harness cause, not yet proof that
all returned field values agreed. The harness now hashes a fixed tuple of all four immutable fields;
unit coverage checks both reordered equivalent objects and changes to each field.
The original run remains failed verification; it is not retroactively certified.
The second originally approved claim slot will verify canonical proof equality.

The second claim slot passed canonical equality for all 100 responses: one new
claim, 99 identical retries, 62.507 requests/s, p95 760.379 ms, p99 809.890 ms and
zero HTTP/application errors. This is a short 20-VU retry burst, not sustained
capacity. Both admission repetitions passed 1,000 allocated offers with no
overselling (7.630/7.124 seconds, 131.062/140.375 offers per scenario-second).
The first polling repetition passed all 600 requests from 100 VUs, with zero errors.

The second polling repetition returned 600 HTTP responses with zero HTTP errors
and preserved its 33 confirmed/33 offered/34 waiting cohort, but k6's summary
context reinitialized the module and reevaluated session headroom against the
end time. That incorrectly demanded time for another full run and prevented
summary export. The runner now supplies a bounded execution-start timestamp for
all contexts; initial full-duration-plus-120-second session validation remains
mandatory. Stale/future/missing starts are rejected, and the runner's independent
fresh-session gate remains unchanged. The failed export is retained, not silently
rerun or relabeled as a passed harness run; raw point measurements remain available.

## Measured baseline and résumé handoff

[Full API report](API_BENCHMARKS.md) and
[sanitized per-run JSON](metrics/2026-10-29-api.json) preserve all twelve attempts.
All six scenario types ran. Seven attempts passed every runner check; the second
polling run's 600 zero-error responses were recovered from raw points, without
relabelling its failed export. The first claim attempt remains failed proof
verification. The initial connection smoke remains a failed harness setup attempt.

Both sequential repetitions passed 100 new joins with zero errors (p95
502.169 / 549.514 ms). The 100-VU new-join burst failed with 100 timeouts; its
post-drain inventory held 100 unique FIFO entries and one active offer against
capacity one. This and the failed 1,000/minute scenario require join throughput
hardening. Second sustained/burst attempts were not repeated after known overload.
No product performance optimization or before/after improvement is claimed.

Across the attempts, 116 sampled inventory checks and final/post-drain checks
found no overselling, duplicate membership, invalid claims or FIFO violations.
Observed lock waiters reached four; no deadlock counter increase was recorded.
App/generator sampled peak working sets were 220,917,760 / 333,643,776 bytes.
Hosted database CPU/memory remains unavailable; raw per-run CPU deltas, limitations
and the distinction between HTTP completion and later commits are in the report.

Latest validation: 184 unit cases across 20 files; 42 real PostgreSQL integration
cases in required CI; 24 real-provider desktop/mobile browser cases locally, all
passing in their final executions. This is 250 distinct cases, not code coverage.
Lint, TypeScript and production build passed. The browser suite's earlier mobile
timing failure and subsequent 24/24 rerun remain documented above.

| Checkpoint on `feat/performance-hardening` | Full commit SHA | Required CI |
| --- | --- | --- |
| Session renewal / actual HTTP budget | `7591d0d9f4b2963744994bc2312f4f4220626581` | [40953485839](https://github.com/DharmBharodiya/nextin/actions/runs/40953485839), passed |
| Admission browser synchronization | `2793100d1b35b1f9b5d674a7e62b6fb7ad7def5f` | [40956497814](https://github.com/DharmBharodiya/nextin/actions/runs/40956497814), passed |
| Canonical immutable-proof comparison | `241a2641273e0a33e62c4dd34ae26bafe9e61722` | [40959950475](https://github.com/DharmBharodiya/nextin/actions/runs/40959950475), passed |
| Stable start-time session gate | `31b4f48f96d9c8ca53fe82f8a31eb2246f65a4bf` | [40961236542](https://github.com/DharmBharodiya/nextin/actions/runs/40961236542), passed |

Each was pushed and independently verified through the authenticated GitHub API:
exact SHA/branch/push event, latest run attempt and required completed `validate`
job. No merge was performed. The measured app stayed pinned independently of
tooling commits. Final results documentation receives its own pushed CI checkpoint.

Remaining work as of 2026-10-29: optimize network round trips while holding the per-drop join
lock without weakening correctness; obtain a newly bounded comparison approval;
measure the same failed workload before/after; repeat affected browser/load flows.
The present results do not establish public high-traffic readiness or complete
all Day 5 optimization/product-hardening requirements. No schema migration was
added in this testing pass and no privileged credential is published.

Final scoped cleanup completed: all 1,001 benchmark accounts removed. Read-only
database verification returned zero users/drops/queue entries/offers/claims, nine
migrations and no Cron extension. The exact owned benchmark server process was
verified by its checkout/port before termination and its stopped state confirmed.
The Auth ledger charged 7,687/8,008 units, including the conservative 500-unit
legacy reserve; this is not an exact measured request total. Original development
configuration/data was excluded. Private raw evidence remains ignored.

## Continuation — 2026-11-16

Resumed from clean `feat/performance-hardening` at
`81d6407b29962dbd62c36ec58b53c3a410872370`, still based on latest main
`cd7d994cbcf6fe1ac8739de16f0f403d179cf7d1`. Fetched remote refs and independently
verified exact-SHA push CI and required `validate` success for both branches via
authenticated GitHub API ([main](https://github.com/DharmBharodiya/nextin/actions/runs/38770544932),
[feature](https://github.com/DharmBharodiya/nextin/actions/runs/40964054858)).
This continues Day 5, without starting Day 6 or merging the branch.

First checkpoint moves the measured join contention candidate into a single
PostgreSQL function through migration 0009. Locking, FIFO numbering, duplicate
retry ordering, capacity eligibility, private projections, database deadlines and
the independent verified-session boundary remain enforced. No pool increase,
timeout relaxation, cache substitution or new infrastructure is introduced.
Admission and snapshot recovery remain separate from durable membership creation.

Regression coverage adds integer-limit retry behavior, unsupported isolation,
revoked client execution and an organizer-pause race with an observed real lock
barrier. Existing concurrent duplicate/distinct joins, rollback and claim/admission
tests exercise the new primitive. Local lint, TypeScript and all 190 unit cases
passed. Real PostgreSQL tests await the disposable CI service; no local PostgreSQL
or Docker executable is available. No hosted migration, live browser run or load
has been performed for this checkpoint. The local production build passed, and
all ten migration sources parse; the new custom snapshot preserves the existing
table schema. Exact commit/CI evidence follows after the pushed run finishes.

The October 29 benchmark artifacts remain historical. Its approval expired;
new target verification and an explicit bounded comparison approval are required
before setup/load. No new throughput figure or improvement percentage is claimed.

Checkpoint `71e1476a9d39d8f35fa73202ebeeb13adbcb641a` was pushed; exact
[CI 43941194662](https://github.com/DharmBharodiya/nextin/actions/runs/43941194662)
failed its PostgreSQL job (45 passed, one failed). The new isolation test attempted
to construct Drizzle from a raw postgres-js transaction without driver options;
it threw a parser-options TypeError before reaching the function. Feature work
stopped and failure logs were retrieved. The corrective test uses the existing
Drizzle transaction API with the requested isolation level, preserving SQLSTATE
25001, counter-rollback and normal-retry assertions. No product/security checks
were relaxed, and no hosted migration/load occurred while CI was failing.

Corrective checkpoint `1a565043387a8cfa58756e521c0b9ac87132e203` passed exact
[CI 43941931549](https://github.com/DharmBharodiya/nextin/actions/runs/43941931549),
including all 46 PostgreSQL cases, independently verified by authenticated API
and latest-attempt required `validate` result. Migration 0009 was then applied
to the authorized development/test database after its non-destructive review:
ten applied migrations, zero pending, all checksums matched; TLS certificate and
hostname verification remained enabled. No benchmark or production migration ran.

The next checkpoint hardens unknown mutation outcomes. Joining/claiming can commit
before a response is lost; the waiting room now performs one authoritative status
GET after network/abort/server failures instead of automatically repeating a POST.
A failed recovery GET does not loop or invent success, and a 401 hides private
state. Existing polling, offline behavior, eight-second request deadline, layout
and server-side confirmation authority are preserved.

Local lint, TypeScript, production build and all 196 unit cases passed. All 24
real-provider desktop/mobile browser cases passed in 34.3 seconds with no skips
or flaky cases, using the authorized account and scoped fixture cleanup. The
visitor journey forwarded a real authenticated join, observed HTTP 201, aborted
only the browser response, then recovered entry #1 by GET without another POST.
Further concurrent retries still returned that same membership and one offer.
No load test or throughput claim is included in this browser regression.

Read-only benchmark preflight on November 16 failed Auth DNS resolution
(`ENOTFOUND`). The user was asked to restore/verify the isolated project and its
ignored benchmark configuration; development configuration remains separate.
New setup and load waited for restored connectivity, isolation verification and
renewed explicit budget approval, all recorded below.

Recovery checkpoint `de0b157066a88a1fb4c64f2580d5b49f41fbde22` passed exact
[CI 43943359692](https://github.com/DharmBharodiya/nextin/actions/runs/43943359692),
independently verified through the authenticated API and latest-attempt required
`validate` job. The user restored the paused/unhealthy Supabase projects. Fresh
read-only benchmark preflight then passed with the original separate fingerprint,
PostgreSQL 17.11/READ COMMITTED, verified TLS/hostname, confirmed-email Auth,
zero users/drops, nine matching applied migrations, one pending and no Cron.

The comparison-tooling checkpoint pins approved app SHAs in build state, manifests
and registry attempts; allows prebuilding both versions before session creation;
records clean committed harness source separately; and preserves total budgets
while enforcing per-version repetition limits. Reviewed migration count/digest and
an intact applied-history prefix replace the obsolete hardcoded nine-source gate.
Auth setup preserves the scoped cleanup reserve. Offline tests reject unapproved
sources, missing/duplicate source lists, invalid repetition/count budgets, changed
or non-prefix migration histories, and cross-source budget refunds.

[The exact new pilot proposal](../benchmarks/COMPARISON_APPROVAL.md) compares
baseline `3e272b1e56110fc28b6440f9025f6ad9c18fc3c5` with the CI-passing optimized
`de0b157066a88a1fb4c64f2580d5b49f41fbde22`. It requests at most 101 real identities,
1,001 Auth HTTP attempts, six scoped launches, 406 timed requests and six canaries.
Both use the same ten-migration database; only migration 0009 is pending there.
When it was written, no approval record, benchmark migration, account setup or load
existed. The pilot ran on November 17 (next section). The separately approved
1,000-joins/minute comparison it was meant to precede has not been run.

Local lint, TypeScript, all 198 unit cases and production build passed for the
comparison controls. The preceding real-provider 24-case browser regression and
46-case CI PostgreSQL run remain the integration evidence for unchanged app code.

## Approved comparison execution — 2026-11-17

The user explicitly approved the reviewed 101-identity/406-request pilot. Fresh
preflight verified the same isolated target, empty Auth/drop data, matching nine
applied migrations and only 0009 pending, verified CA/hostname, confirmed-email
Auth, READ COMMITTED and no Cron. Exact required CI for both app sources and
harness `c845f9a13319c9f499f3ba739694735c3d148d6e` was independently reverified
via API ([harness CI 43945570862](https://github.com/DharmBharodiya/nextin/actions/runs/43945570862)).

Recorded a new private scope/expiry and actual approval without reusing the expired
October budget. Applied only migration 0009 to the benchmark database; built both
approved app versions before minting sessions. Provisioned 101 real confirmed SSR
sessions, preserving the cleanup reserve and provider pacing. No security settings,
pool size, timeout, app dependency versions or original development data changed.

All six approved runs and six canaries executed. Baseline smoke/sequential passed;
its burst failed with 100 timeouts and zero successful HTTP joins. The immediate
snapshot held 35 memberships; a stable post-drain snapshot held 100 unique FIFO
memberships and one active offer against capacity one, with zero lock waiters.
The failed result remains unchanged. After verification, stopped only the owned
baseline process and started the optimized prebuilt revision on the same port.

All optimized profiles passed: 203 new HTTP joins, zero errors or duplicate responses.
Sequential p95 was **665.46229 → 272.64025 ms (59.03% lower)**; batch RPS was
**1.678909 → 4.091106 (2.44×)**. Its 100-VU burst completed 100/100 joins in
4.581463 seconds, p95 4,510.018 ms, versus zero successful baseline responses.
No percentage burst-latency change is claimed for the censored failed baseline.

[The detailed report](QUEUE_COMPARISON.md) and
[sanitized full-precision JSON](metrics/2026-11-17-queue-comparison.json) retain
all outcomes, 43 invariant snapshots, contention and process-resource observations.
One batch per source/profile, fixed order, cache/provider/network variation and
shared-host overhead limit inference. This pilot does not establish sustained
1,000/minute throughput, production SLOs or completion of Day 5.

Scoped cleanup removed all 101 accounts and six launches. Independent read-only
verification returned zero users/drops/entries/offers/claims, ten migrations and
no Cron; both owned servers stopped. Exactly 505 SDK fixture Auth HTTP attempts
were counted within the 1,001 ceiling. Raw sessions/logs remain private/ignored.

Pinned npm installs disclosed 23 full-audit findings (11 moderate, 12 high). The
separate runtime-only audit returned one moderate Next.js package finding covering
two cache-disclosure advisories and no high/critical runtime findings. Existing
versions were retained for the approved controlled comparison. A reviewed security
update is required before public release; the October zero-runtime-finding result
is historical. No automatic/forced npm fix or weakened check was used.

During final required validation, the local 16.4.3 build compiled but exited with
`SecurityFatalError`; it was recorded as failed. The documented upstream fixes and
registry versions were verified, and only Next.js plus matching ESLint config
were patched to 16.4.5 on the current branch, after all measurements and cleanup.
Measured 16.4.3 source revisions, metrics and original findings remain unchanged.

Separate security commit `8f42a706195b394a823a930cbb9a52e7a4e4e05c` was pushed
and passed exact [CI 44171794035](https://github.com/DharmBharodiya/nextin/actions/runs/44171794035),
verified by authenticated API and latest-attempt required `validate` job. Local
lint, TypeScript, 198 unit cases, production build and all 24 real-provider browser
cases passed (50.7 seconds; zero skips/flaky cases). Fresh runtime audit returned
zero findings. The full install audit retains 22 development-tool findings
(10 moderate / 12 high). See [security review](SECURITY_UPDATE_2026_11.md).
No extra pilot traffic was generated to relabel results on the patched runtime.

## Merge review regression correction — 2026-11-18

The clean branch review started at `e708900f1e51fc46781d318df139e40fa9c2dd45`.
Its exact push [CI 44172938339](https://github.com/DharmBharodiya/nextin/actions/runs/44172938339)
and latest-attempt required `validate` job were independently verified through the
authenticated API. No PR existed. Remote main was unchanged, with 26 feature
commits ahead and none behind. No merge or new feature was started.

Fresh local lint, TypeScript, 198 unit tests and the production build passed.
The initial live browser run returned 21 passed / three failed: organizer edit
refresh/publication assertions and the initial mobile queue-enabled assertion
started their five-second UI deadline before dependent network work completed.
The edit API had returned 200; refreshing the server-rendered page is a separate
request. Initial queue arrival similarly starts an authenticated status GET.

The correction waits for the actual matching server-component refresh after edit
and publication, asserts its HTTP 200, and additionally asserts the publish POST
returned 200. The queue journey waits for the matching initial GET, checks 200
and an empty saved entry before checking the enabled button. Existing five-second
UI assertions, application deadlines, identity checks and scoped cleanup remain.
No sleeps, retries, skipped cases or relaxed assertions were introduced.

An intermediate diagnostic waited for `Response.finished()` on streamed refreshes
and caused two organizer test timeouts; those failures are retained here. That
unsuitable end-of-stream wait was removed. The focused desktop organizer journey
then passed in 14.8 seconds. Final full-suite results follow in the merge summary.

The corrected complete live desktop/mobile browser suite passed all 24 cases in
35.3 seconds, with zero skips, retries or flaky cases. Fresh lint and TypeScript
passed after the correction. Test fixtures were removed through their existing
scoped cleanup. No benchmark traffic was generated during this review.
