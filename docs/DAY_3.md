# Day 3 checkpoints

Branch: `feat/visitor-queue`, created from merged Day 2 main commit
`c2c1848cb61e66c56434987ca315b966a8f93645`. The reviewed CI gate is retained
from `feat/launch-builder`; no main merge or shared-history rewrite is authorized.

Each checkpoint runs relevant local checks, reviews the diff, commits, pushes,
and waits for the exact SHA's required GitHub Actions jobs before the next starts.

| Checkpoint | Independently testable result |
| --- | --- |
| CI gate | Existing mandatory workflow preserved on the new branch |
| Queue schema | Migration, membership/number uniqueness, foreign keys, immutable position, RLS |
| Visitor identity | Verified SSR identity and safe return to the intended launch |
| FIFO transaction | Locked per-drop allocation, idempotent retry, concurrent joins and rollback |
| Queue HTTP contract | Server-derived identity, private own-entry status, safe public counts |
| Waiting room | Actual persisted number/status, polling, loading/error/disconnected states |
| Organizer counts | Owned total/waiting counts and launch eligibility |
| Integration | Existing tests preserved, desktop/mobile visitor journey, documentation |

Only verified identity and queue membership are in scope. Offers, expiration,
claims, Redis, WebSockets, payments, and a public SDK remain later work.

## Implemented HTTP contract

| Method | Route | Result and authorization |
| --- | --- | --- |
| POST | `/api/queue/[slug]` | Verified visitor, exact canonical Origin, empty JSON object; own entry |
| GET | `/api/queue/[slug]` | Verified visitor; own entry or null, safe launch/status snapshot |
| GET | `/api/queue/[slug]/stats` | Published launch only; aggregate total/waiting counts |
| GET | `/api/drops/[id]/queue` | Verified owner; aggregate total/waiting counts and eligibility |

No endpoint accepts a visitor ID or client-assigned number. Private responses
are `private, no-store` and vary on Cookie. Drafts are concealed with 404.
Unauthenticated requests return 401, invalid input 400, wrong Origin 403,
ineligible new joins 409, and unavailable dependencies 503 with sanitized errors.

Scheduled and live launches accept new joins only at/after their start instant.
Paused and ended launches reject new joins. A retry returns an existing entry
even after pause/end; reading it never allocates a position or an invitation.
Waiting membership may exceed invitation capacity. Capacity is planned inventory,
not a queue size limit or a count of remaining invitations.

## Schema checkpoint validation

Migration `0003_true_doctor_faustus.sql` was reviewed before application.
Certificate/hostname-verified local database connection passed. Four applied
migration checksums match; no pending migrations. Six live PostgreSQL tests
passed, exercising Day 2 constraints plus queue uniqueness, foreign keys,
immutable identity/number/join time, and visitor-only RLS/direct-write denial.
Tests create scoped launches inside rolled-back transactions, never live Auth users.

## FIFO checkpoint validation

Lint, typecheck, and 76 unit tests passed. The local PostgreSQL suite passed
12 tests with one explicitly skipped distinct-visitor case; that case runs only
in disposable CI PostgreSQL with synthetic Auth-schema fixtures. Live tests use
the authorized organizer as a verified visitor and clean up only scoped launches.
Tests exercise actual transaction code: 16 concurrent duplicate joins, persistent
reconnection, insertion failure, outer rollback, a competing join behind rollback,
launch-state restrictions, idempotent paused/ended retries, and private-entry isolation.
This is correctness coverage, not a throughput or latency benchmark.

## Queue API checkpoint validation

This checkpoint added join/private status/public stats routes; owner stats followed
in the dashboard checkpoint below. Lint, typecheck, 91 unit tests, production build, and both
desktop/mobile public-launch browser tests passed. PostgreSQL passed 14 live tests
with one distinct-visitor CI-only case skipped. Browser checks exercise actual
published counts, unauthenticated join/status rejection, injected identity-query
rejection, and draft-stat concealment, alongside the existing public page and PNG.
All public browser fixture launches were cleaned up.

## Waiting-room checkpoint validation

The public placeholder is replaced by the real verified visitor waiting room.
All 97 unit tests passed, including joining, failed-update retry, offline recovery,
expired-session privacy, closed launches, and malformed snapshot rejection.
Production build and 12 relevant desktop/mobile browser tests passed, including
actual confirmed-account sign-in/return, a real join, six concurrent authenticated
retries, refresh persistence, offline/reconnect, expired cookies, public queue API,
and homepage/protected-route regressions. Scoped launches/entries were cleaned up.
Desktop and 320px screenshots were visually reviewed; axe found no waiting-room
violations. `DESIGN_SYSTEM.md` records existing approved rules without redesign.

## Organizer-count checkpoint validation

Dashboard and launch management now read owner-filtered total/waiting counts
from the same PostgreSQL snapshot as launch facts. The private statistics API
checks verified ownership, conceals other owners' launches, and disables caching.
An actual database regression test protects correlated count qualification.
Lint, typecheck, 98 unit tests, and production build passed. PostgreSQL passed
16 live tests; the distinct-visitor fixture test remains CI-only. All 22 browser
tests passed, including the preserved Day 2 launch/share-card journey and real
visitor entry reflected in organizer counts, refresh, logout, and private API
denial. Desktop/mobile layouts and accessibility were checked; fixtures cleaned up.

## Integration and handoff

All requested Day 3 features are implemented locally. Existing Day 2 authentication,
launch CRUD/publication, public pages, and share-card functionality remain covered.
Only obsolete availability copy changed on the homepage; its design is preserved.

Final implementation checks executed: lint, typecheck, 98 unit tests, production
build, and all 22 desktop/mobile Chromium tests passed. The latest PostgreSQL
suite passed 16 tests with one explicit CI-only distinct-visitor skip. Disposable
PostgreSQL CI executes that additional concurrent-visitor case. Tests cover actual
domain transactions, 16 duplicate concurrent joins, 12 distinct concurrent visitors
plus an initial entry, FIFO numbers/waiting counts, rollback/conflicting joins,
foreign keys/uniqueness/immutability/RLS, private ownership, and launch restrictions.
These workloads assert correctness; they provide no throughput measurements.

Browser checks use the authorized confirmed account and real production-server
responses, including six concurrent authenticated retries, saved themes, pause/resume,
reload persistence, offline recovery, expired cookies, private API denial, and
owner counts. No browser Auth identity or queue response is fabricated. Desktop,
mobile, and 320px screenshots were reviewed; axe found no violations in tested
pages. Scoped test launches/entries were cleaned up. No live Auth users were created or deleted.

Migration `0003_true_doctor_faustus.sql` is applied locally alongside the unchanged
three Day 2 migrations. All four checksums match and none are pending. Remote
session-pooler connections verify TLS certificates and hostnames. No new external
configuration is required for local Day 3 beyond the existing real Day 2 settings.
Apply reviewed migrations to another authorized deployment before using its queue.

Known limitations: hosted deployment, real confirmation-mailbox clicks, Safari/Firefox
certification, and controlled k6 load measurement remain unperformed. CI intentionally
lacks hosted Supabase secrets and skips live account browser tests; those all ran
locally. Polling provides moderate updates rather than push delivery. A queue number
is a stable FIFO identifier, not an invitation or a promise of availability.

Day 4 remains unimplemented: admission offers, expiry, idempotent verified-recipient
claims, transactional capacity protection, competing final-slot/expired-claim tests,
and authoritative offer/claim dashboard counts. Keep the existing drop-before-entry
lock order and use new version-controlled migrations. No Redis, WebSockets, Stripe,
or public SDK was added. Main has not been merged by this work.

## Verified checkpoint history

All commits below were pushed to `feat/visitor-queue`. The exact SHA/branch/push
event and latest-attempt required `validate` job were verified through authenticated
GitHub API access (`gh` is not installed). Every listed run passed before the next
checkpoint began. The final documentation commit and its exact CI run are reported
in the completion handoff, since a commit cannot include its own SHA.

| Checkpoint | Full commit SHA | GitHub Actions result |
| --- | --- | --- |
| Preserve CI gate | `b186399f717eab60fabcddf7e950e26b6cd62cad` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38277111280) |
| Queue schema and migration | `04920979fdabbbf484655c06f327fb898810bc3f` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38278068368) |
| Verified visitor auth and safe launch return | `e056431d98f34cf921e539a3853aaaab64aa446e` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38279845881) |
| Transactional FIFO, duplicate handling, concurrency and rollback | `d225f9ebfea11e34e80f65c843da7af1dab22d85` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38292397441) |
| Secure queue APIs and public aggregate counts | `6910705f90a14cc1a6411d9e78e0748df0756d3d` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38296013188) |
| Responsive real waiting room and verified visitor browser journey | `1301d8e40c967e9ba5bb12d683350e26b0fd0ce1` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38299070507) |
| Authoritative owner queue counts | `e61077f7d5f21938c1a490a53651de852cb998b7` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38301897233) |
| Availability copy, saved themes, pause/resume browser regressions | `4134cc866f2a06aa8b3f4d1403e1ccb692c51ab1` | [Passed](https://github.com/DharmBharodiya/nextin/actions/runs/38329519281) |
