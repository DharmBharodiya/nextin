# Nextin

A launch page and waiting room for products with a limited number of spots.

**Status:** it runs locally against a Supabase project. It has not been deployed, and it is not ready for public high-traffic use. See [known limits](#known-limits).

## The problem

You have 100 beta invitations and 5,000 people arrive at once. A simple "count the claims, then insert one" check breaks: two requests read the same count, both see a free spot, and you give away 101. Retries after a timeout can take a second spot, and people who never respond hold spots that others want.

Nextin gives each verified visitor one numbered place in a queue, offers spots in order, and takes back any offer that isn't claimed in time.

## How it works

1. An organizer creates a launch with a capacity and a start time, then publishes it.
2. A visitor signs in with a confirmed email and joins. They get a permanent queue number; joining again returns the same one.
3. Free spots are offered to the next people in line. An offer lasts five minutes by default.
4. The visitor claims the offer and gets a reference code. Claiming again returns the same code.
5. Unclaimed offers expire and the spot goes to the next person. An expired visitor can't rejoin that launch.

Queue order is the order in which the database processes joins, which can differ slightly from the order people clicked. The waiting room checks for changes every 10 seconds while it is visible. Nobody is emailed about an offer, so a visitor has to keep the page open.

## Architecture

One Next.js app and one PostgreSQL database. There is no Redis, message queue or WebSocket server.

```mermaid
flowchart TD
    B["Browser<br/>polls every 10 s"] --> N["Next.js app<br/>pages, API routes, access checks"]
    N -->|verify session| A["Supabase Auth"]
    N -->|"postgres.js, 5 connections per process"| P[("PostgreSQL<br/>queue, offer and claim functions")]
    C["pg_cron, every minute"] -->|expire and offer| P
```

The stack is Next.js 16 (App Router), React 19, TypeScript, Supabase Auth, PostgreSQL 17 and Drizzle migrations. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the details.

## How overselling is prevented

The rule is: **active offers + confirmed claims ≤ capacity**. PostgreSQL enforces it, not the app, so it does not depend on how many app servers are running.

- **One lock per launch.** Joins, offers, claims and expiry all lock the launch's row first, so work on one launch happens one step at a time.
- **Counting under the lock.** [`nextin_process_admission`](drizzle/0005_admission-processing.sql#L2) expires old offers, counts what is taken, and only then offers what is left.
- **A second check at commit.** [`nextin_capacity_guard`](drizzle/0008_admission-isolation.sql#L15) counts again when a transaction commits and rejects it if it would go over capacity. This also covers SQL that bypasses the functions above.
- **Safe retries.** [`nextin_claim_offer`](drizzle/0006_idempotent-claims.sql#L1) returns the existing claim if there is one. [Unique constraints](drizzle/0004_wooden_mentor.sql#L26-L28) allow one claim per offer and per queue entry.
- **One place per visitor.** [`nextin_join_queue`](drizzle/0009_atomic-queue-join.sql#L3) checks for an existing entry under the lock, backed by a [unique constraint](drizzle/0003_true_doctor_faustus.sql#L10).

Deadlines use the database clock, read after the lock is held, so a late claim is refused even if the cleanup job hasn't run.

One gap: deleting a user's account also deletes their claim, which frees the spot. The app has no account deletion feature, but an admin could do this in Supabase.

## Local setup

You need Node 22.13.1 or a later 22.x release, and a [Supabase](https://supabase.com) project. There is no fully offline setup yet.

1. Install packages: `npm ci`
2. Follow [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) to set up email confirmation, the callback URL and the database certificate.
3. Copy `.env.example` to `.env.local` and fill it in. Git ignores `.env.local`; never commit it. No service-role key is needed.
4. Read [docs/MIGRATIONS.md](docs/MIGRATIONS.md), then check the connection, apply the migrations and confirm them:

   ```sh
   npm run db:check
   npm run db:migrate
   npm run db:status
   ```

5. Start the app with `npm run dev` and open <http://localhost:3000>.

Offers also need a scheduled job, so that they expire when nobody has the page open. Enable Cron in the Supabase dashboard, then run `npm run cron:install` and `npm run cron:status`.

The first build downloads fonts from Google. On Windows PowerShell you may need `npm.cmd` instead of `npm`.

## Tests

These need no database:

```sh
npm run lint
npm run typecheck
npm test
```

> [!WARNING]
> `npm run test:db` and `npm run test:e2e` can use the **hosted database in your `.env.local`**. They sign in to a real account, create launches, and delete the ones they created. Point `.env.local` at a project made for testing, never at production. Pause the `nextin-admission` cron job before running `test:db`, because it can change test data mid-run.

`test:db` uses a disposable database only when `TEST_DATABASE_URL` is set, as it is in CI. Before the first `test:e2e`, run `npm run build` and `npx playwright install chromium`.

| Suite | Tests | In CI |
| --- | ---: | --- |
| Unit | 198 | All run |
| PostgreSQL integration | 46 | All run, on a disposable PostgreSQL 17 |
| Browser (desktop and mobile Chromium) | 24 | 16 run; 8 need hosted credentials and are skipped |

The integration tests run real competing transactions: 16 duplicate joins, 16 admission runs for one spot, 16 identical claims, and claims racing expiry or closing. They do not cover many different people claiming scarce spots at once, several app servers, or a server dying mid-request.

## Load results

These are small runs on one Windows laptop, with the app and k6 sharing the machine and a hosted Supabase database. They used Next.js 16.4.3 and have not been repeated on the current version. Most ran once or twice, so treat them as early evidence, not as limits the system can sustain.

| Test | Result | What it doesn't show |
| --- | --- | --- |
| 1,000 joins per minute | **Failed** (October 2026). 14 of 19 completed requests timed out. | Joining has since been rewritten, but this target **has not been retried**. |
| 100 people joining at once | 0 of 100 succeeded before the rewrite; 100 of 100 after, with a p95 of 4.5 s | One run of each version |
| 100 joins, one at a time | p95 fell from 665 ms to 273 ms with the rewrite | One run of each version |
| 100 claim requests | 1 claim and 99 identical retries; p95 760 ms | **One visitor retrying one offer**, not 100 people competing |
| 1,000 offers | Created in 7.1 s and 7.6 s | There were **1,000 spots for 1,000 people**, so it could not have oversold |
| 100 visitors polling | No errors in 600 requests; p95 2.3 s | Two runs; the second one's summary failed to export and was recovered from raw data |

**About the 760 ms claim p95:** it was mostly start-up. The run was 100 requests in 1.6 seconds, and 18 of the 20 slowest were among the first 20 sent. Later groups of 20 had medians of 163–245 ms. The likely cause is requests waiting while the five database connections opened, but that hasn't been confirmed. An earlier claim run had a p95 of 878 ms and is recorded as failed, because its check for identical responses was faulty.

**About overselling:** no run exceeded capacity. The better evidence is the integration tests and the constraints above, because no load test has had many different people competing to claim a few spots.

Full reports, including every failed run: [October baseline](docs/API_BENCHMARKS.md), [November join comparison](docs/QUEUE_COMPARISON.md) and the [metrics JSON](docs/metrics). The tooling is in [benchmarks/](benchmarks).

## Known limits

- No rate limiting or bot protection. One person can join with several email accounts.
- No lock or statement timeouts, so one stuck transaction can block a launch.
- No health check, metrics or server-side error logging.
- Every queued visitor's status check takes the launch lock, so adding servers won't speed up one busy launch.
- Email delivery hasn't been tested from a real inbox, and browser tests cover Chromium only.

## More

[Product spec](docs/MASTER_SPEC.md) · [Design system](docs/DESIGN_SYSTEM.md) · [Working rules](AGENTS.md) · Development logs: [Day 1](docs/DAY_1.md), [2](docs/DAY_2.md), [3](docs/DAY_3.md), [4](docs/DAY_4.md), [5](docs/DAY_5.md)

## License

[MIT](LICENSE). The fonts in `assets/fonts` have their own licenses, included alongside them.
