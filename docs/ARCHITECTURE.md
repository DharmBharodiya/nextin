# Nextin architecture

Day 5 benchmark tooling is isolated from the application under `benchmarks/`.
Read-only preflight verifies a separate hosted project and TLS; explicit target,
migration and bounded workload approval is required for setup. A detached clean
worktree builds a separate production app on localhost:3200 without `.env.local`.
Public Auth settings enter the build; database credentials enter runtime only;
Admin credentials are restricted to scoped fixture provisioning/cleanup. Private
artifacts stay in ignored `.benchmarks/`, outside CI browser uploads. There is no
benchmark-only application route, identity bypass, new service or engine change.

Comparison approvals pin one/two full app revisions and an explicit migration
count/digest. Per-version build state allows both builds before session provisioning
and sequential serving on the same port. Fixtures and registry attempts bind to
their app SHA; total run budgets remain shared, with per-app repetition limits.
The runner refuses dirty harness source and records its SHA separately from the
app SHA. Migration setup requires an intact known prefix of applied migrations;
Auth setup reserves two cleanup HTTP attempts per recorded identity.

Day 5 continuation replaces the multi-round-trip join transaction with the
server-only `nextin_join_queue(text, uuid)` function (migration 0009). It keeps the
same drop lock, duplicate-before-counter ordering, database-time eligibility and
overflow guard in one PostgreSQL call. It is explicitly VOLATILE so statements
after a contended lock use fresh READ COMMITTED snapshots; see PostgreSQL's
[function snapshot rules](https://www.postgresql.org/docs/17/xfunc-volatility.html).
It is SECURITY INVOKER with a fixed `pg_catalog` search path; PUBLIC, anon and
authenticated execution are revoked. Only the existing server identity boundary
supplies the visitor ID. Membership still commits separately from admission and
snapshot projection, preserving retry recovery if subsequent processing fails.
Apply migration 0009 before deploying the corresponding server code. The
[November 17 controlled pilot](QUEUE_COMPARISON.md) measured lower sequential p95
and a successful 100-visitor burst on pinned 16.4.3 app revisions. Its one-batch
results do not establish sustained capacity or measurements for later Next.js
versions, including the current 16.5.3. See the current [merge handoff](DAY_5.md) for validation,
rollout order and remaining release limits.

Days 2–4 implement authentication, PostgreSQL-backed launches, branded PNGs, verified FIFO queues, expiring admission offers, idempotent claims, scheduled processing and owner statistics. The Day 1 design remains intact; availability copy reflects implemented features. Product scope and admission invariants come from [MASTER_SPEC.md](MASTER_SPEC.md); workflow comes from [AGENTS.md](../AGENTS.md).

## Stack and structure

Next.js 16.5.3 App Router, React 19.3.0, strict TypeScript 5.9.3, Tailwind 4.3.3 with the existing Turbopack loader, and ESLint 9.39.5. Preserve Cache Components and Partial Prefetching. Exact dependencies are in the lockfile. Use a modular monolith; no Redis or extra infrastructure. The November queue pilot used its pinned 16.4.3 sources; see the [later security updates](SECURITY_UPDATE_2026_11.md).

```text
src/app/
  layout.tsx                     # Existing fonts, metadata, skip link
  globals.css                    # Tokens and editorial responsive styles
  (marketing)/                   # Preserved homepage and marketing shell
  (auth)/                        # Login/signup and server actions
  auth/callback/                 # Default-template PKCE exchange
  dashboard/                     # Protected light workspace and loading/errors
    drops/new/                   # Draft builder
    drops/[id]/                  # Edit and publish/pause/resume/end
    drops/[id]/share/            # Owner-only share studio
  d/[slug]/                      # Published launch page
    opengraph-image/             # Explicit public PNG Route Handler
    status/                      # Verified visitor waiting room
  api/drops/                     # List/create, owner read/edit/state/share routes
    [id]/queue/                  # Owner-only queue counts
  api/queue/[slug]/              # Verified join/own status and public stats
  api/offers/[id]/               # Recipient-only offer/claim status
    claim/                       # Verified idempotent confirmation
src/components/{auth,drops,queue,ui}/ # Accessible native editorial controls
src/lib/auth/                    # Supabase clients, identity, config/redirects
src/lib/                         # Launch validation, dates/countdown, DB options
src/server/{db,drops,admission,share}/ # Server-only database, domain, image rendering
src/proxy.ts                     # Refresh and cookie forwarding
assets/fonts/                    # Licensed static PNG fonts
drizzle/                         # Reviewed SQL, snapshots, journal
scripts/                         # Sanitized connectivity/migration checks
tests/{unit,integration,e2e}/
.github/workflows/ci.yml
```

Geist Sans, Instrument Serif, and Geist Mono remain the approved typefaces. Marketing is dark; auth/dashboard are warm light. Public pages and images use the same monochrome palette, whitespace, thin dividers, and restrained controls. No homepage redesign or fabricated metrics.

## Identity and sessions

`@supabase/ssr` creates a fresh cookie-backed client per request. Proxy refreshes tokens and forwards updated cookies while preserving SDK private-cache headers. Auth responses never enter shared caches. Server Components await `connection()` before initializing a request-specific client under Cache Components.

Sensitive domain functions independently call server `auth.getUser()` and require a confirmed, nonanonymous user. `getSession()` and client identifiers do not authorize anything. Dashboard layout guards protect navigation; domain guards protect data. Cookie writes in actions/callbacks must succeed; read-only components rely on Proxy persistence. Logout clears the current browser session.

Signup supports the default Supabase confirmation template using a canonical `/auth/callback` PKCE redirect. The callback exchanges the code, verifies the user, and permits only safe dashboard or validated `/d/[slug]` and `/d/[slug]/status` destinations. Failed confirmation retains that safe destination for normal sign-in afterward. Missing, expired, replayed, or unverifiable codes cannot grant access. Cross-browser confirmation requires normal password sign-in afterward. No custom token-hash template or service-role credential is assumed.

Visitors reuse the same verified SSR account/session as organizers. `getVerifiedVisitor()` returns only the verified user ID; queue operations never accept an identity from the browser. Email confirmation remains mandatory. The account forms preserve the intended launch through signup, login, and PKCE confirmation, with visitor-specific explanatory copy and unchanged organizer behavior. This follows the [Supabase SSR guidance](https://supabase.com/docs/guides/auth/server-side/creating-a-client?queryGroups=framework&framework=nextjs).

`APP_URL` is validated as HTTPS in hosting or HTTP on local loopback. Request-supplied hosts are never canonical origins; mutation Origin must match exactly. Public keys are validated and privileged keys rejected. See [Supabase setup](SUPABASE_SETUP.md).

## PostgreSQL boundaries

`drops` stores UUID id/owner, unique slug, title/description, positive integer capacity, timezone-aware start, five-state status, three themes, and timestamps. Owner references existing Supabase `auth.users(id)`. An owner/creation index supports the dashboard; a database trigger maintains `updated_at`. Strict input validation rejects extra fields and identity/status injection. Creation derives verified owner and draft status server-side.

Owner RLS restricts authenticated reads. Anonymous table access and direct client write grants are revoked, so mutations must traverse verified server routes and domain rules. A privileged database connection bypasses RLS; every organizer query therefore also binds the verified owner id. Public queries select only published title/description/slug/capacity/start/status/theme and omit owner/id/email.

Runtime uses lazy Drizzle/Postgres clients with prepared statements disabled for pooler compatibility and a small connection pool. Remote TLS always verifies certificates and hostnames. Optional CA comes from ignored `DATABASE_SSL_CA_PATH` locally or server-only PEM `DATABASE_SSL_CA` on a host. Migration tooling uses a direct/session connection and prefers `MIGRATION_DATABASE_URL` over `DATABASE_URL`. `db:status` checks applied hashes and pending count; Git preserves SQL LF line endings. Never edit applied SQL. See [migration review](MIGRATIONS.md).

## Implemented HTTP contract

| Method     | Route                       | Authorization and result                           |
| ---------- | --------------------------- | -------------------------------------------------- |
| GET        | `/auth/callback`            | PKCE exchange; dashboard redirect or sign-in error |
| GET        | `/api/drops`                | Verified organizer; own `{drops}`                  |
| POST       | `/api/drops`                | Verified organizer; owned draft, 201 `{drop}`      |
| GET, PATCH | `/api/drops/[id]`           | Verified owner; read/update `{drop}`               |
| POST       | `/api/drops/[id]/publish`   | Verified owner; publish/resume                     |
| POST       | `/api/drops/[id]/pause`     | Verified owner; pause                              |
| POST       | `/api/drops/[id]/close`     | Verified owner; end                                |
| GET        | `/api/drops/[id]/share`     | Verified owner; private PNG preview/download       |
| GET        | `/d/[slug]/opengraph-image` | Published projection; public PNG or 404            |
| POST       | `/api/queue/[slug]`        | Verified visitor; empty JSON object and exact Origin; 201 new / 200 retry |
| GET        | `/api/queue/[slug]`        | Verified visitor; own `{queue}` snapshot or null entry |
| GET        | `/api/queue/[slug]/stats`  | Published-only aggregate `{stats}`; no participant data |
| GET        | `/api/drops/[id]/queue`   | Verified owner; private aggregate `{stats}`, status and eligibility |
| GET        | `/api/offers/[id]`       | Verified recipient; own offer, deadline, database time and claim |
| POST       | `/api/offers/[id]/claim` | Verified recipient; exact Origin and empty JSON; 201 new / 200 retry |

Queue POST returns `{queue, created}`; GET returns `{queue}`. A snapshot contains
safe launch facts, `canJoin`, own entry `{id, entryNumber, status, joinedAt}` or null,
and actual `waitingAhead` or null. `admission` contains database `serverNow`, a sold-out
boolean, only the caller's offer/deadline and their durable claim/reference. No
visitor/owner IDs, emails, other entries or server counter are serialized. Public
stats retain only slug, launch status, eligibility, total and waiting counts; the
owner-only endpoint adds active offers, confirmed claims, expired offers and available
capacity. Queue/offer requests reject query parameters; the 1 KiB streamed
JSON body must be an empty object. Identity, position, time, and status injection
are rejected. All responses are no-store; private snapshots vary on Cookie.
Errors are `{error, code}` with 400 invalid input, 401 missing/unverified session,
403 invalid Origin, 404 missing/draft launch, 409 ineligible new join, or sanitized
503 dependency failure. Claim errors also include 404 absent/other-recipient offer,
409 closed launch and 410 expired offer. Domain operations independently verify
sessions before DB access; identities and claim references are never accepted as authorization.

Create/PATCH JSON is `{title, description, slug, capacity, startsAt, visualTheme}`. Capacity is an integer; start is ISO with an explicit offset. The browser converts local datetime to UTC. DTOs never include owner/email. Errors are `{error, fieldErrors?}`: 400 invalid input, 401 missing identity, 403 wrong/missing Origin, 404 absent/other-owner launch, 409 occupied slug/forbidden transition, 503 unavailable dependency. Private responses use no-store/Vary Cookie and omit provider details.

Edits and state transitions lock the owned row inside a transaction. Published slugs remain stable; ended launches cannot edit/resume. Publication chooses scheduled/live from database wall time after locking. Scheduled launches become eligible at their start; requests and Cron process actual offers. Capacity edits clean overdue inventory first and reject reductions below occupied invitations with 409 and a capacity-field error. Valid edits/publication/resume process eligible waiting entries; pause preserves unexpired offers and close expires active ones inside the same transaction. Repeated operations are idempotent. No deletion UI is implemented.

Dashboard list and management reads bind verified owner IDs and project actual
total/waiting/active/confirmed/expired/available counts plus eligibility in the same
SQL statement as the launch. Active offers have a future database deadline and an
unended launch; overdue/ended active rows count as expired before cleanup. Available
capacity subtracts valid offers and claims; the processor cleans overdue rows before
allocating. Indexed correlated counts explicitly qualify outer drop ID and status in
Drizzle single-table selections. The owner-only stats endpoint repeats identity
and ownership checks; other-owner or missing launches both return 404. Refresh
queue counts uses a server refresh with loading state. No offer, claim, remaining
inventory, or performance counter is invented.

## Public pages and share images

`/d/[slug]` reads a published-only projection. Drafts remain concealed through this route even from their organizer. Pages show title/description, UTC date, planned capacity, theme, and a countdown initialized from a decoded database epoch snapshot. Paused/ended messages replace the countdown. The waiting-room link preserves the launch through verified sign-in; capacity never implies allocated or remaining invitations.

`/d/[slug]/status` conceals missing/draft launches before requiring verified visitor
authentication. The protected server component reads the caller's real snapshot.
The client validates snapshots, shows the immutable assigned number, actual waiting
ahead and joined time, and submits only `{}` to join. It checks immediately, on
focus/reconnection, and every 10 seconds while visible, with a shared in-flight
guard and an eight-second abort timeout. Failed/offline updates retain explicitly
labeled last-known data. 401 hides private entry data and offers safe sign-in;
404 hides the entry and reports an unavailable launch. Loading/error boundaries
and manual retry are present. Real admission states show waiting, an expiring offer,
claim progress, durable confirmation/reference, expired offer and sold-out launch.
The countdown uses a database-time anchor and monotonic elapsed browser time; only
the server decides deadline validity. Background polls do not imply a claim is in
progress. No wait estimates or progress percentages are invented. Light/dark saved themes and the existing
typefaces/tokens are preserved; no homepage design changes.

The owner studio privately previews drafts and downloads real 1200 × 630 PNGs. Minimal uses Geist with serif brand emphasis; Editorial uses Instrument Serif for the title; Poster uses the approved dark palette. Private `theme=minimal|editorial|poster` selects a preview/download without mutating saved configuration; invalid values return 400. `download=1` adds a slug/theme attachment filename. Preview loading/error/retry and clipboard/manual-copy states are present. Draft public-link copy is disabled.

Public images use the saved launch theme and return 404 for drafts/missing slugs. Metadata explicitly sets canonical, Open Graph, and Twitter large-image URLs from `APP_URL`. A normal image Route Handler avoids inheriting dynamic image-file metadata into the private waiting room. Rendering uses [Next.js ImageResponse](https://nextjs.org/docs/app/api-reference/functions/image-response), bundled static fonts/licenses, and stable launch facts. Production traces include font assets. No external image service, bucket, stored PNG, or live queue values are needed.

## Tests and delivery

Lint, types, Vitest/RTL, real PostgreSQL integration, production build, and Playwright run before completion. PNG tests inspect real signature/dimensions and render normal/long/unbroken titles in all themes. Database assertions cover constraints, owner RLS, direct-write denial, defaults/UTC, and update trigger, rolling back rows.

Browser coverage includes protected access, confirmed-account session/logout, create/edit/publish/pause/resume/end, duplicate slugs, draft concealment, copied links, previews/downloads, crawler metadata, accessibility, and desktop/mobile/320px layouts. Playwright owns production port 3100 with matching canonical origin. Credential-bearing traces/videos are disabled and organizer screenshot emails masked. Test launches are removed only by their scoped identity/slug.

Current totals at `0a3d22b` (2026-11-18): 198 unit tests in 21 files, 46 PostgreSQL integration tests and 24 browser cases (12 journeys on desktop and mobile Chromium), 268 in all. CI runs the unit and integration suites in full and 16 of the browser cases; the other eight need hosted credentials and run locally. Counts in the day-by-day sections below describe those checkpoints.

CI uses disposable PostgreSQL 17 and a minimal Auth-schema fixture, applies real migrations, and checks hashes, constraints/RLS, and public-page/PNG rendering without hosted secrets. Live organizer tests skip without explicit credentials; fixtures do not claim provider authentication coverage. A real confirmation-email click still needs mailbox participation. Chromium tests are not full cross-browser certification or a performance benchmark.

## Transactional queue, introduced on Day 3

`queue_entries` and the per-drop `next_entry_number` are versioned in migration
0003. Entries have a positive assigned integer, verified-user foreign key,
timezone-aware join/update times, and `waiting` status. Membership and numbers
are unique per drop; database triggers make assigned identity/number/time immutable.
Only an entry's visitor can read it through client RLS, and client writes are revoked.

`src/server/admission/queue.ts` is the shared server-only transaction primitive.
At READ COMMITTED it locks the published drop with `SELECT FOR UPDATE`, checks
for an existing visitor entry, checks launch eligibility using database wall time
after locking, increments the drop counter, and inserts the entry atomically.
Duplicate retries return the same entry without advancing the counter, including
after pause/end. Drafts return 404; new paused/ended/future-start joins return 409.
Scheduled launches open at their start instant without cron. FIFO is the order of
successful serialized transactions committing on that drop, not browser timestamps
or the order requests began. PostgreSQL does not promise fairness between requests
that race to acquire a row lock. A rolled-back transaction consumes no number.
This uses [PostgreSQL row locking](https://www.postgresql.org/docs/current/explicit-locking.html).

Status uses one SQL statement for the published launch, only the caller's entry,
and the actual number of waiting entries ahead. Assigned numbers remain stable;
they are not a fabricated countdown, estimated wait, or moving rank. Queue length
is independent of invitation capacity. Day 4 also blocks new entries when all
invitations are confirmed; retries still retain the original entry.
The integer counter stops accepting new entries before overflow (2,147,483,647).
Launch edits/publication/pause/close already lock the same row, so conflicting
state changes serialize with joining. Always acquire the drop lock before entries
in admission operations to maintain a consistent lock order.

Database tests execute the same TypeScript domain through `tsx` with the server-only
module condition. Live tests use only the authorized account and scoped launches
with cleanup. Multiple synthetic visitors are restricted to guarded disposable CI
PostgreSQL, never provider Auth. Concurrency is tested with a five-connection pool.

The waiting room requires a verified SSR session and is marked noindex. It renders
real persisted entry number/status and waiting-ahead count; no entry is created by
a GET or page load. The client validates snapshots and polls every 10 seconds only
while visible, refreshes on focus/reconnection, times out requests after 8 seconds,
and prevents overlapping join/poll operations. Offline/errors retain labeled last
data; a 401 hides private entry data and offers sign-in with a safe launch return.
404 hides unavailable entries. All three existing themes share the approved tokens.

Unknown mutation outcomes (lost/aborted responses or server failures after a
possible commit) trigger one status GET after the in-flight mutation ends. The
client does not automatically send another join/claim. A failed recovery read
retains labeled last data and returns to ordinary manual/reconnection/visible
polling recovery; it cannot create a confirmation. A recovery 401 hides private
membership/proof and requires verified sign-in as usual. Read deadlines and claim
deadlines are unchanged. Browser tests execute a real join and drop only its
response, proving recovery from persisted state without a second POST.

The Day 3 local validation ran 98 unit tests, 16 live PostgreSQL tests, and all 22
desktop/mobile browser tests. The additional distinct-visitor PostgreSQL case is
restricted to disposable CI fixtures. Existing Day 2 auth, launch management,
public-page, and PNG tests remain part of the full suite. See [DAY_3.md](DAY_3.md)
for checkpoint evidence and limitations.

## Day 4 transactional admission

Migrations 0004–0008 add durable offers/claims, queue states, bounded per-drop TTL,
composite foreign keys, unique active offer/entry claims/references, immutable
deadlines/proofs, visitor-only read RLS and revoked direct client writes/execution.
No previous migration was edited or table rebuilt. See [migration review](MIGRATIONS.md).

`nextin_process_admission` is one atomic PostgreSQL statement/transaction when called
directly. At READ COMMITTED it locks the drop before any child, reads wall time after
locking, expires overdue offers and selects waiting entries by immutable entry number.
It issues at most the available capacity and 100 offers per call. Deferred constraints
count every stored active offer plus claims against capacity; overdue rows remain
conservatively occupied until cleanup. Insert triggers also acquire the parent lock.
Writes under repeatable read/serializable fail closed (25001), preventing stale-snapshot
capacity checks; read-only snapshots are unaffected. The configured database default
was verified as READ COMMITTED. Never change this assumption silently.

Membership joining commits separately from processing, so a processing failure leaves
a durable waiting entry for retry. Verified own-entry status requests may invoke the
processor but never create membership. The subsequent projection is one SQL snapshot.
All mutation paths use the same parent mutex: allocation locks entries then inserts
offers; expiry updates offers then their entries; claims lock drop, owned entry and
offer. Child order cannot conflict while that drop mutex is held. Multi-drop ticks
acquire drop locks in UUID order, at most 100 drops per tick.

`nextin_claim_offer` verifies the recipient, returns an existing claim first, checks
the database deadline after lock acquisition, and changes offer/entry plus inserts
the unique immutable claim/reference atomically. The accepted timestamp is the
database claim decision under lock, not a browser timestamp. Expired attempts commit
cleanup/reallocation before the HTTP wrapper emits 410; throwing inside an enclosing
transaction would instead roll back that cleanup. Rollback never leaves a partial
entitlement. Closing and expiration never reverse confirmed claims.

TTL defaults to 300 seconds, configurable through trusted per-drop database settings
from 1–3600 seconds; changes affect only new offers. Expired entries are terminal:
their numbers/history remain and released capacity goes to the next waiting entry.
FIFO means increasing committed server entry order, not fairness among racing HTTP
requests. Pauses stop new allocation but valid offers remain claimable.

Supabase Cron runs `select public.nextin_admission_tick()` as `nextin-admission` every
minute through the same functions, without an HTTP endpoint/worker secret. Its bounded
batch is atomic; failure/interruption rolls back and retries on a later tick. Enable
the [Cron integration](https://supabase.com/docs/guides/cron/install), review the job,
then use `npm run cron:install` / `npm run cron:status`. It is enabled and verified in
the authorized development project, including offline persisted expiry. Scheduling
may add up to the next minute plus execution/backlog/polling delays; claims always
check deadlines immediately. No instantaneous delivery or throughput is promised.

Validation covers real concurrent allocation, duplicate claims, expiry/claim and
close/claim races, positive capacity reduction, rollback/recovery, authorization,
RLS, metrics and unsupported isolation. At the Day 4 checkpoint the local run passed
115 unit tests, 36 hosted PostgreSQL cases and 24 desktop/mobile browser cases, with
three additional multi-visitor SQL cases in disposable CI. See [Day 4 evidence and limitations](DAY_4.md).

## Hosting

Local Auth, session-pooler TLS, and migrations are verified. Hosting requires actual Vercel values, HTTPS `APP_URL`, PEM CA, and matching Supabase Site URL/callback allowlist. Verify SMTP/delivery limits before public signup. No production hostname or credentials are invented, and no deployed release is claimed. Keep secrets out of Git and merge only reviewed, passing feature branches.
