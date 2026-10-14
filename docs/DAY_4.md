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

The schema migration is applied in the authorized development database. The user
confirmed the configured Supabase project is isolated development/test only and
authorized scoped tests with the existing confirmed organizer. No offers,
claims, scheduled jobs or UI states are claimed as implemented at this checkpoint.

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
