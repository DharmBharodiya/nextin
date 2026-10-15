# Day 4 admission engine

Branch `feat/admission-engine` starts from merged Day 3 main
`f70993821ad60d55ffa995ed5865123ebd4cb253`. Main and final Day 3 required CI
were independently verified before edits; the working tree was clean.

## Checkpoints

1. Additive offer/claim schema, composite foreign keys, RLS and constraints.
2. Shared PostgreSQL admission/expiry functions and concurrent transaction tests.
3. Verified, idempotent claims, durable references and private API tests.
4. Supabase Cron processing through the same database functions, safe recovery.
5. Existing waiting-room offer, countdown, claim, confirmation and expiry states.
6. Owner-authorized actual offer/claim/capacity metrics.
7. Full regression, browser coverage, architecture and handoff documentation.

Each checkpoint runs relevant checks, reviews/stages only relevant files,
commits and pushes, then verifies the exact SHA's required CI before continuing.

## Transaction design

READ COMMITTED transactions lock the drop first, then entry/offer rows. All
capacity-changing operations, including organizer edits, share that drop lock.
Admission expires overdue active offers using database time after locking, counts
occupied inventory, selects waiting entries by immutable FIFO number and allocates
only available capacity. PostgreSQL functions are shared by server requests and
Supabase Cron so scheduling cannot use different transition rules.

An expired entry is terminal for this MVP: its number/history remain, and freed
capacity goes to the next waiting entry. No silent requeue or indefinite retry at
the front. Pauses prevent new offers, but existing valid offers remain claimable;
closing ends new allocations and expires remaining active offers, retaining claims.
Claims lock drop then entry/offer, verify server-derived visitor ownership and
database deadline, and atomically insert the unique claim and mark entry/offer.
Authorized identical retries return the stored claim, including after launch end.

Offer duration defaults to 300 seconds and is persisted per drop (1–3600 seconds)
so Cron and requests agree. No client-supplied duration or visitor identity is trusted.
Scheduled processing should run every minute; expiration validity is enforced at
claim time even if scheduling is delayed. Processing/recovery is idempotent.

## Current status

The configured Supabase project is authorized for development/test only, without
real users or production data. Day 4 implements the schema, locked FIFO allocation
and expiry, verified claim APIs, waiting-room states, six owner metrics and safe
organizer mutations. Nine migrations match with none pending. The reviewed Cron
job is active and actual offline expiry is verified. Existing Auth, launch builder,
public pages, share cards and the approved visual identity are preserved.

Schema validation: lint, typecheck, 98 unit tests and production build passed.
Real PostgreSQL passed 19 tests with one CI-only distinct-visitor test skipped.
Five applied migration checksums match with none pending. New offer/claim tests
roll back scoped records and exercise real constraints and RLS. A composite-FK
test fixture was corrected to avoid violating the independent active-offer unique
index first; both assertions now execute independently. No assertions were weakened.

## Schema migration review

`0004_wooden_mentor.sql` adds offer/claim tables, three queue states and a bounded
per-drop duration defaulting to five minutes. Composite foreign keys prevent
cross-drop/cross-entry claims, a partial unique index permits only one active offer
per entry, and unique claim entry/offer/reference prevent duplicate entitlements.
Times are finite timezone-aware instants; claimed time must precede expiry.
Visitor-only RLS reads are allowed; anonymous/public access and direct client writes
are revoked. Existing drops/queues/auth accounts and four applied SQL files remain
unchanged. The migration does not drop/truncate/delete existing records or enable
a scheduled job. The generated unique-key/FK statement order was corrected before
application; applied migration sources will never be edited.

## Processing migration review

`0005_admission-processing.sql` adds the shared atomic processor, immutable offer
identity/deadlines/terminal states, insert-time parent locking, and deferred
capacity guards on offers, claims and drop updates. Overdue offers conservatively
occupy inventory until transitioned to expired; cleanup and allocation happen in
the same locked transaction. The guard counts all `active` rows plus claims, so
even delayed cleanup cannot overallocate. Client roles cannot execute processing.

Only live or arrived scheduled launches allocate, in increasing entry-number
order, at most 100 offers per processing call. Pauses preserve valid offers;
ended launches expire active offers without changing claims. Expired entries are
terminal. Interrupted/failed transactions roll back entry and offer changes;
later processing retries from durable state. No scheduled job is enabled yet.

The implementation uses [PostgreSQL row locks](https://www.postgresql.org/docs/17/explicit-locking.html)
and [deferred constraint triggers](https://www.postgresql.org/docs/18/sql-createtrigger.html).
Scheduling will use the existing [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart)
database function mechanism, not an unauthenticated HTTP worker.

Processing validation: lint, typecheck and 98 unit tests passed. PostgreSQL passed
24 live tests; two distinct-visitor cases remain disposable-CI-only. Six applied
migration checksums match, none pending. Sixteen simultaneous processors consumed
one final slot; actual rollback/recovery, deadline expiration, idempotent cleanup,
launch-state restrictions, client execution denial and commit-time capacity checks
passed. The processor is still an internal primitive; no scheduled job or request
integration is enabled yet.

## Claim HTTP contract

`GET /api/offers/[id]` requires the verified recipient and returns only their
offer/claim, deadline and database time. `POST /api/offers/[id]/claim` requires
the verified recipient, exact canonical Origin and an empty JSON object. Query
parameters and supplied identities are rejected. Results are private/no-store.
New claims return 201, authorized retries 200, invalid input 400, missing identity
401, wrong Origin 403, missing/other-recipient offers 404, closed launches 409,
expired offers 410 and sanitized dependency failures 503. A failed expiry attempt
commits cleanup before the HTTP error; it does not roll back released capacity.

`0006_idempotent-claims.sql` locks drop, recipient entry and offer, checks for an
existing authorized claim first, expires overdue offers, and compares the database
deadline again after waiting for locks. A successful transition writes one shared
confirmation timestamp into offer and claim, changes entry status, and persists a
UUID reference atomically. Confirmed claim records are immutable. Client execution
is revoked. No existing data is deleted or reconstructed and scheduling is unchanged.

Claim validation: lint, types, 103 unit tests and production build passed. Real
PostgreSQL passed 29 tests with two disposable-CI-only cases skipped. Sixteen
concurrent claim attempts produced one entitlement/reference; authorized retries
remain successful after launch end. Wrong-recipient reads/claims, expired attempts,
durable cleanup, interrupted claim rollback/retry, immutable references and a
claim/expiry race blocked past the database deadline passed. Seven migration
checksums match with none pending. An initial local migration/test setup failure
did not reproduce: the unchanged reviewed migration succeeded on diagnostic retry,
the confirmed test-account sign-in was reverified, then the entire SQL suite passed.
No underlying cause or failed check is represented as a diagnosed fix.

## Scheduling setup and migration review

`0007_admission-scheduling.sql` adds the shared, privileged-only bounded tick;
it installs no extension or job and changes no existing data. Candidate drops are
processed in UUID order, at most 100 per tick and 100 offers per drop. Each drop
uses the same lock/expiry/allocation function as requests. The whole tick is atomic:
interruption/failure rolls back the batch and the next execution retries safely.
Failures propagate to Cron monitoring rather than being hidden. Tests pass only
their created drop IDs, never processing unrelated development launches.

After migrations and the visitor UI are ready, `npm run cron:install` registers
the named `nextin-admission` job every minute; rerunning updates only that owned
job. `npm run cron:status` reports configuration and the latest execution without
printing database credentials. Supabase Cron/pg_cron must be enabled first at
Dashboard → Integrations → Cron. No HTTP secret, Edge Function, Redis or worker
service is required. The job is deliberately not activated at this checkpoint.
Normal cleanup/allocation can wait up to the next minute plus job/runtime delays
and visitor polling; validity at claim time is always checked immediately against
the database deadline. More than 100 eligible drops or a failed/interrupted job
can delay background updates; no instantaneous expiration delivery is promised.

Scheduling validation: lint/typecheck passed; real PostgreSQL passed 30 tests with
two disposable-CI-only cases skipped. Eight migration checksums match, none pending.
The scoped batch interruption/concurrent-recovery test passed without processing
unrelated launches. The user enabled pg_cron; `cron:status` independently verified
it is installed with no Nextin job registered. Activation remains deferred until
the visitor UI is ready and the recorded job definition has been reviewed.

## Visitor integration

Verified joining and own-entry status reads lazily invoke the same processor only
for an existing entry belonging to that verified visitor. GET never creates a queue
entry. It may expire/allocate offers; these transitions remain idempotent and locked.
The following read is a single SQL snapshot of launch, own entry/latest offer/claim,
waiting-ahead count, sold-out boolean and database time. No other recipient's proof
or organizer-only admission metrics are projected. Fully claimed launches reject
new membership while authorized existing-entry retries retain their record.

The waiting room keeps the approved layout/tokens and now displays actual offers,
claim loading/error recovery, durable confirmation/reference, expiry and sold-out
states. A monotonic elapsed-time countdown is anchored to database snapshot time;
it never authorizes or disables a claim based solely on browser time. The backend
deadline is authoritative. A validated successful API confirmation can display its
proof immediately, followed by a private server refresh. Session expiry hides both
entry and confirmation. Offline/uncertain responses preserve labeled last data.

Visitor validation: lint/types, 110 unit tests, 31 live PostgreSQL tests (two
CI-only distinct-visitor cases skipped), production build and four relevant
desktop/mobile browser journeys passed. The new journey exercises actual saved
waiting membership, UI joining/offer/claim, six concurrent successful retries,
persistent proof after reload, sold-out confirmation, rejected expired claims,
expired history and private-session denial. Existing queue persistence, theme,
offline and organizer-count checks remain; their waiting count now correctly
becomes zero after one real active offer, also asserted directly in PostgreSQL.

Desktop/mobile/320px screenshots were reviewed. Axe reported no violations on
the successful rerun. Local checks exposed and fixed an invalid native-main role,
a duplicated content ID retained by hidden Suspense fallback markup, and a poll
label that incorrectly implied claiming. Loading has its own landmark ID and valid
heading; background polls retain accessible content. No axe rule or test is skipped.
The recurring job remains unregistered pending the remaining verification.

## Visitor checkpoint CI correction

Visitor commit `84221287e2689633b6936e0b26535b16c6af9e98` failed
[CI run 38680393807](https://github.com/DharmBharodiya/nextin/actions/runs/38680393807).
Feature development stopped. The latest job log and browser trace were retrieved.
All lint/type/unit/PostgreSQL/checksum/build steps passed; the mobile public-page
accessibility scan failed on `aria-allowed-role`, `landmark-one-main` and
`page-has-heading-one` across all retries. The trace identified the existing public
launch loading fallback's invalid native-main status role and missing heading.

The corrective change gives that fallback valid semantics, an approved heading
and its own ID, preserving a unique actual-content skip-link target. The browser
test waits for the real launch heading before scanning the whole page and retains
the zero-violations assertion. Safe stage diagnostics preserve useful failures
without printing credentials. No accessibility rules or checks were disabled.

The correction passed lint, types, production build and desktop/mobile public-page
checks locally. Commit `f4a671a260c8c350c73bb5cf00e0333ca714bc59` passed the required
validate job in [run 38686163694](https://github.com/DharmBharodiya/nextin/actions/runs/38686163694),
independently verified through the authenticated API before feature work resumed.

## Isolation guard migration review

`0008_admission-isolation.sql` replaces only the existing insert-lock and deferred
capacity-trigger functions. They reject writes outside READ COMMITTED with SQLSTATE
25001, preserving the parent lock and occupied-inventory constraint. A repeatable
snapshot must never silently miss a competing committed offer. Read-only snapshots
are unaffected; application/Cron transactions use the verified READ COMMITTED
database default. No tables, records, privileges or applied migration sources change.
Real PostgreSQL tests cover allocation/claim rollback under repeatable read,
serializable claim rejection, capacity-edit rollback and successful ordinary retries.

Validation passed lint, types and 33 live PostgreSQL tests (two distinct-visitor
cases are reserved for disposable CI). Nine applied checksums match; none pending.

## Organizer admission metrics

Owner-authorized list, management and stats reads include total joined, waiting,
active offers, confirmed claims, expired offers and available capacity in the same
SQL snapshot as launch facts. Active means unexpired and not ended; overdue or
ended active rows count as expired even before cleanup. Available is capacity minus
valid offers and durable claims, floored at zero; assigning that inventory still
requires the locked processor, which cleans overdue rows first. No claim is reversed.
Indexed correlated subqueries explicitly qualify the outer drop ID and status.
Other owners receive 404, private responses are no-store, and public projections
remain unchanged. The existing divided dashboard rows and responsive facts show
the actual values, with refresh/loading/error behavior and no fabricated counters.

The new live journey also exposed the same invalid-main-role and missing-heading
loading semantics in the legacy workspace boundary. Dashboard loading fallbacks
now use native main landmarks, headings, status paragraphs and distinct IDs; the
resolved UI keeps its unique content target. Full-page axe assertions are retained.

Validation passed lint, types, 110 unit tests, 35 live PostgreSQL tests (two
disposable-CI-only cases skipped), production build, and all four desktop/mobile
visitor/organizer journeys. Dashboard screenshots were reviewed, including 320px;
axe reported no violations after the loading correction.

## Organizer mutation safety

Edits lock the verified owner's drop, clean overdue inventory without allocating,
and reject capacity below active offers plus confirmed claims with an actionable
409/capacity-field error. The database constraint remains the final guard and maps
to the same safe conflict response. Valid edits then process available inventory
inside that same transaction. Publish/resume allocates eligible waiting entries;
pause preserves valid offers and expires overdue ones; close immediately expires
all active offers. Repeated operations retain safe recovery and confirmed claims.
State decisions use database wall time after acquiring the lock. Unit tests cover
the owner-lock/error path; PostgreSQL tests race close against claim and reject
positive capacity reduction below two concurrent confirmed claims in disposable CI.
Live browsers exercise resume/pause, valid paused claiming, capacity edits and
stored immediate close cleanup on only their uniquely identified test launches.

Validation passed lint, types, 115 unit tests, 36 live PostgreSQL tests (three
distinct-visitor cases reserved for disposable CI), production build and all 24
desktop/mobile browser tests, including the existing authentication, launch builder,
share studio, public-page/PNG and offline queue journeys.

## Public eligibility consistency

Final review found the existing public aggregate endpoint still used Day 3's
start/state-only eligibility. It now also checks confirmed inventory, matching
verified joining, private status and owner metrics when a launch is fully claimed.
The PostgreSQL snapshot test asserts this and retains aggregate/privacy checks.
The homepage keeps its approved headline/layout and development status, while its
small availability note now reflects working timed offers and confirmations.

Validation passed lint, types, all 115 unit tests, 36 live PostgreSQL tests (three
disposable-CI-only cases skipped), production build and all ten affected public
page/homepage desktop/mobile browser tests. No existing test was removed.

## Operational verification

After visitor UI readiness and definition review, cron:install registered only
`nextin-admission`, schedule `* * * * *`, command
`select public.nextin_admission_tick()`. cron:status verified the extension,
active job, expected command and actual succeeded execution at 2026-10-15 06:04 UTC.
Earlier checkpoints deliberately left the job unregistered.

A uniquely named test launch used the authorized confirmed account, one saved entry
and a one-second offer. After creation/initial processing, observation made only
SELECTs: no visitor GET, claim or manual tick. The actual job persisted offer and
entry as expired with zero claims. Cleanup bound only that launch's ID, owner and
unique slug. No shared reset/truncate or live Auth mutation ran. This proves offline
execution, not a latency or load benchmark.

Client certificate-chain and hostname verification were rechecked successfully.
The pooler's separate internal backend socket reports no TLS; it does not describe
the verified client handshake. TLS verification was never disabled. No credentials,
connection strings, keys, certificates or credential-bearing traces were committed.

No further local configuration is required for the development flow. Production
needs real hosting/HTTPS origin, provider callbacks, server-only database/CA settings
and its own reviewed Cron installation. Default-template PKCE behavior is preserved;
clicking a real confirmation email remains a manual release check.

## Validation summary

| Check | Executed result |
| --- | --- |
| ESLint / TypeScript | Passed. |
| Vitest | 115 passed across 14 files. |
| Authorized hosted PostgreSQL | 36 passed; three distinct-visitor cases intentionally restricted to disposable CI. |
| Disposable PostgreSQL 17 CI | All 39 passed, including exact FIFO reuse and positive capacity reduction below two concurrently confirmed claims. |
| Production build | Passed. |
| Playwright | All 24 desktop/mobile cases passed in the final full run with Cron active; ten affected public/homepage cases also passed after the eligibility/copy correction. |
| Database/TLS/migrations | Verified client certificate/hostname; nine applied checksums match, zero pending. |
| Actual Supabase Cron | Active expected job, successful execution and offline saved expiry; scoped fixture cleaned. |

Real SQL transactions use a five-connection pool: sixteen competing processors or
duplicate claims, held-lock expiry races, close vs claim, rollback/interrupted batch
recovery, authorization/RLS, immutable proofs, isolation guards and metric consistency.
Synthetic Auth rows exist only in guarded disposable localhost CI PostgreSQL. They
do not simulate hosted identity. Eight live browser cases skip in CI without provider
credentials; those cases ran locally against the authorized confirmed account.

Hosted SQL regression ran before Cron activation. Before rerunning it, use disposable
PostgreSQL or pause only the isolated test project's named admission job, then restore
and verify it. A worker can legitimately change a pre-processing fixture. No unrelated
jobs/data are modified. The README records this explicit deterministic-test prerequisite.

## Limits and remaining release work

TTL is persisted per drop (300-second default, range 1–3600), affecting new offers
only; there is no organizer TTL control. Expired entries are terminal with retained
history. Processing is bounded to 100 drops and 100 offers/drop per tick; backlog
and failures can delay updates, while claim deadlines stay enforced under lock.
Visible clients poll every ten seconds. No wait estimate or throughput is invented.

Load measurement, Firefox/Safari certification, real confirmation-mailbox clicks
and production deployment remain release work. No email notifications, Redis,
WebSockets, Stripe, public SDK, referral/lottery or multi-region system was added.
No required Day 4 engine/UI subfeature is being deferred to later phases.

## Pushed checkpoint history

All rows use `feat/admission-engine`. Exact SHAs/latest required validate jobs
were independently verified through the authenticated GitHub API because gh is
unavailable. Push success was never substituted for CI. The failed visitor commit
stopped feature work until the corrective commit passed; checks/security stayed intact.

| Checkpoint | Full commit SHA | Required CI outcome |
| --- | --- | --- |
| 1. Offer/claim schema and constraints | `722e4738fd696c91f4997bcbcfccab7d7f116bcb` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38616487167) |
| 2. Locked FIFO processor, expiration, capacity guards | `ed516f3b4292d1e1d80bba3e41fd81692be03acd` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38620202746) |
| 3. Verified idempotent claim API and immutable references | `bfedaaf0b5f317df90abb5a51b7de696c3cd61bc` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38626795019) |
| 4. Scoped recoverable scheduler and Cron setup tooling | `c1e1bb4201bb50b38c24e5803b1c818bcd84fc5e` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38662370895) |
| 5. Real visitor offer/countdown/claim/confirmation/expiry journey | `84221287e2689633b6936e0b26535b16c6af9e98` | [Failed; corrected in checkpoint 6](https://github.com/DharmBharodiya/nextin/actions/runs/38680393807) |
| 6. Public launch streaming accessibility correction | `f4a671a260c8c350c73bb5cf00e0333ca714bc59` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38686163694) |
| 7. Enforce READ COMMITTED for admission writes | `f0494eed227ccc0b12b4065eeff4749287110acd` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38687227148) |
| 8. Authoritative organizer admission metrics | `4946fa96d333ecc3cea99f257e44ff5b1de397be` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38688120226) |
| 9. Safe organizer capacity edits and launch-state transitions | `c7b2efdcb627aaa69beb8ed40c3ba4708ebcd7d2` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38688725305) |
| 10. Consistent sold-out public eligibility and availability copy | `b9f2086486267fd9d559c7f35f77211b08f7445a` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38689364579) |

The documentation commit containing this handoff is verified separately; delivery
reports its full SHA and matching Actions URL. Main has not been merged or rewritten.
The next task is review/merge approval, controlled load measurements and hosting.
