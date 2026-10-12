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

## Planned HTTP contract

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

Join/private status/public stats routes are implemented. Owner stats remain the
dashboard checkpoint. Lint, typecheck, 91 unit tests, production build, and both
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
