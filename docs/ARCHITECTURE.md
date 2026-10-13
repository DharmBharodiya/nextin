# Nextin architecture

Days 2 and 3 implement authentication, PostgreSQL-backed launch management, public pages, branded PNGs, verified visitor identity, and the transactional FIFO queue. The Day 1 marketing design remains intact; availability copy reflects implemented features. Product scope and future admission invariants come from [MASTER_SPEC.md](MASTER_SPEC.md); workflow comes from [AGENTS.md](../AGENTS.md).

## Stack and structure

Next.js 16.4.0 App Router, React 19.3.0, strict TypeScript 5.9.3, Tailwind 4.3.3 with the existing Turbopack loader, and ESLint 9.39.5. Preserve Cache Components and Partial Prefetching. Exact dependencies are in the lockfile. Use a modular monolith; no Redis or extra infrastructure.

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

Queue POST returns `{queue, created}`; GET returns `{queue}`. A snapshot contains
safe launch facts, `canJoin`, own entry `{id, entryNumber, status, joinedAt}` or null,
and actual `waitingAhead` or null. No visitor/owner IDs, email addresses, other entries,
or server counter are serialized. Stats contain only slug, launch status, eligibility,
total and waiting counts. Queue requests reject query parameters; the 1 KiB streamed
JSON body must be an empty object. Identity, position, time, and status injection
are rejected. All responses are no-store; private snapshots vary on Cookie.
Errors are `{error, code}` with 400 invalid input, 401 missing/unverified session,
403 invalid Origin, 404 missing/draft launch, 409 ineligible new join, or sanitized
503 dependency failure. Domain operations independently verify sessions before DB access.

Create/PATCH JSON is `{title, description, slug, capacity, startsAt, visualTheme}`. Capacity is an integer; start is ISO with an explicit offset. The browser converts local datetime to UTC. DTOs never include owner/email. Errors are `{error, fieldErrors?}`: 400 invalid input, 401 missing identity, 403 wrong/missing Origin, 404 absent/other-owner launch, 409 occupied slug/forbidden transition, 503 unavailable dependency. Private responses use no-store/Vary Cookie and omit provider details.

Edits and state transitions lock the owned row inside a transaction. Published slugs remain stable; ended launches cannot edit/resume. Publication chooses scheduled/live from database time. Scheduled display becomes live at its start without cron or admission allocation. Repeating publish/pause/close in the resulting state is idempotent. No deletion UI is implemented.

Dashboard list and management reads bind verified owner IDs and project actual
total/waiting counts plus launch eligibility in the same SQL statement as the launch.
Indexed correlated counts explicitly qualify the outer drop ID, including in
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
and manual retry are present. No wait estimates, progress percentages, offers,
claims, or invitation allocation are shown. Light/dark saved themes and the existing
typefaces/tokens are preserved; no homepage design changes.

The owner studio privately previews drafts and downloads real 1200 × 630 PNGs. Minimal uses Geist with serif brand emphasis; Editorial uses Instrument Serif for the title; Poster uses the approved dark palette. Private `theme=minimal|editorial|poster` selects a preview/download without mutating saved configuration; invalid values return 400. `download=1` adds a slug/theme attachment filename. Preview loading/error/retry and clipboard/manual-copy states are present. Draft public-link copy is disabled.

Public images use the saved launch theme and return 404 for drafts/missing slugs. Metadata explicitly sets canonical, Open Graph, and Twitter large-image URLs from `APP_URL`. A normal image Route Handler avoids inheriting dynamic image-file metadata into the private waiting room. Rendering uses [Next.js ImageResponse](https://nextjs.org/docs/app/api-reference/functions/image-response), bundled static fonts/licenses, and stable launch facts. Production traces include font assets. No external image service, bucket, stored PNG, or live queue values are needed.

## Tests and delivery

Lint, types, Vitest/RTL, real PostgreSQL integration, production build, and Playwright run before completion. PNG tests inspect real signature/dimensions and render normal/long/unbroken titles in all themes. Database assertions cover constraints, owner RLS, direct-write denial, defaults/UTC, and update trigger, rolling back rows.

Browser coverage includes protected access, confirmed-account session/logout, create/edit/publish/pause/resume/end, duplicate slugs, draft concealment, copied links, previews/downloads, crawler metadata, accessibility, and desktop/mobile/320px layouts. Playwright owns production port 3100 with matching canonical origin. Credential-bearing traces/videos are disabled and organizer screenshot emails masked. Test launches are removed only by their scoped identity/slug.

CI uses disposable PostgreSQL 17 and a minimal Auth-schema fixture, applies real migrations, and checks hashes, constraints/RLS, and public-page/PNG rendering without hosted secrets. Live organizer tests skip without explicit credentials; fixtures do not claim provider authentication coverage. A real confirmation-email click still needs mailbox participation. Chromium tests are not full cross-browser certification or a performance benchmark.

## Day 3 transactional queue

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
is independent of invitation capacity; no capacity is allocated on Day 3.
The integer counter stops accepting new entries before overflow (2,147,483,647).
Launch edits/publication/pause/close already lock the same row, so conflicting
state changes serialize with joining. Always acquire the drop lock before entries
in future admission operations to maintain a consistent lock order.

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

The Day 3 local validation ran 98 unit tests, 16 live PostgreSQL tests, and all 22
desktop/mobile browser tests. The additional distinct-visitor PostgreSQL case is
restricted to disposable CI fixtures. Existing Day 2 auth, launch management,
public-page, and PNG tests remain part of the full suite. See [DAY_3.md](DAY_3.md)
for checkpoint evidence and limitations.

## Day 4 admission, not implemented

Add offers and claims in new migrations. Domain code belongs in `src/server/admission/`; future endpoints cover verified recipient claims and owner invitation statistics. Supabase Cron can expire offers through the same domain transaction rules. Introduce Storage only when needed.

Join assigns durable FIFO position transactionally and enforces one verified visitor per drop. Serialize competing capacity operations on the drop row. Active offers plus confirmed claims must never exceed capacity; expired offers cannot be claimed. Enforce unique entry/offer claims and idempotent retries in PostgreSQL, then test conflicting real transactions. Capacity edits must account for occupied inventory once those entities exist. Statistics must be authoritative. Measure before optimizing; no benchmark is fabricated.

Preserve the planned database constraints: `UNIQUE(drop_id, visitor_id)`, `UNIQUE(drop_id, entry_number)`, unique claim offer/entry/reference, and a partial unique index for one active offer per entry. Composite foreign keys must keep offers/claims and their entries in the same drop. Join increments the per-drop sequence under its row lock; committed server admission order defines FIFO, never browser time. Claims lock drop before offer/entry, verify recipient and database expiry time, insert the claim, and update offer/entry atomically. Retries return the existing authorized result. Lazy expiration under the same lock guarantees correctness even when Cron is late. Test joins, final-slot claims, claim/expiration conflicts, retries, rollback, and authorization in real PostgreSQL.

## Hosting

Local Auth, session-pooler TLS, and migrations are verified. Hosting requires actual Vercel values, HTTPS `APP_URL`, PEM CA, and matching Supabase Site URL/callback allowlist. Verify SMTP/delivery limits before public signup. No production hostname or credentials are invented; Day 2 does not claim a deployed seven-day release. Keep secrets out of Git and merge only reviewed, passing feature branches.
