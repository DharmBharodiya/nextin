# Nextin

The launch layer for what’s next. A minimalist launch platform for developers and independent makers.

Nextin supports Supabase SSR authentication, owner-authorized launches, public pages, branded share cards, verified FIFO queues, expiring offers and idempotent invitation claims. The waiting room and organizer dashboard display real persisted state. Day 4 adds transactional capacity protection and Supabase Cron processing while preserving the existing design.

Product scope: [Master spec](docs/MASTER_SPEC.md). Implementation: [Architecture](docs/ARCHITECTURE.md). Design: [Design system](docs/DESIGN_SYSTEM.md). Workflow: [AGENTS.md](AGENTS.md). Checkpoints: [Day 2](docs/DAY_2.md), [Day 3](docs/DAY_3.md), [Day 4](docs/DAY_4.md).

## Local setup

Use Node 22.13.1 and npm 10.9.2, or a compatible newer Node 22 release. Windows PowerShell may require `npm.cmd` and `npx.cmd`.

```sh
npm ci
```

Copy `.env.example` to ignored `.env.local`. Supply the real Supabase URL, publishable key, PostgreSQL connection URL, CA configuration, and `APP_URL=http://localhost:3000`. Follow [Supabase setup](docs/SUPABASE_SETUP.md) for default-template email confirmation, callbacks, and verified TLS. No service-role key is needed. Never commit credentials or downloaded certificates.

Inspect the [version-controlled migrations](docs/MIGRATIONS.md) before applying them to an authorized database:

```sh
npm run db:check
npm run db:migrate
npm run db:status
npm run dev
```

Open http://localhost:3000. Interface fonts retain `next/font`, requiring Google Fonts access on the first build. Social PNG fonts and licenses are bundled locally.

For background admission/expiry, enable Supabase Dashboard → Integrations → Cron
(`pg_cron`). Review `nextin-admission`: every minute (`* * * * *`), SQL
`select public.nextin_admission_tick()`. After migrations and the visitor UI are
ready, register and verify it on the intended project:

```sh
npm run cron:install
npm run cron:status
```

Installation updates only that named job owned by the database role; it installs
no extension and needs no HTTP worker/service-role key/extra secret. The authorized
development project is configured, with actual execution and offline expiry verified.
Production needs the same reviewed setup on its own database.

## Working flow

1. Sign up and confirm your email in the original browser, or sign in with an already confirmed account.
2. Create a launch at `/dashboard/drops/new`. Local launch time is stored as a UTC instant.
3. Save a draft, edit it from the dashboard, then publish. Published URLs stay stable.
4. Visit `/d/[slug]`, copy its public URL, or pause/resume/end the launch.
5. Open `/dashboard/drops/[id]/share`, preview Minimal/Editorial/Poster, and download a real 1200 × 630 PNG. Public social previews use the saved launch theme.
6. As a visitor, enter `/d/[slug]/status`, sign in with a verified email, and join once the launch opens. Refreshing or retrying retains the same saved queue number.
7. Claim an offered invitation before its database deadline and retain the saved reference. Retries/reloads return the same claim. Expired offers are terminal; capacity goes to the next waiting visitor.
8. View total joined, waiting, active offers, confirmed claims, expired offers and available capacity as the owner; refresh launch management for the latest snapshot. Pausing prevents allocation while preserving valid offers. Closing expires active offers and retains claims. Capacity edits cannot invalidate occupied inventory.

Drafts and organizer identifiers never enter public pages/images. Private previews and metrics require ownership. Visitor status exposes only that account's entry, offer and proof. Joining assigns a durable number; processing reserves an offer and a successful claim confirms the invitation. Queue length is independent of invitation capacity; new joins stop when all invitations are confirmed.

Offers default to five minutes. Trusted database configuration can set a drop's
`offer_ttl_seconds` from 1–3600; changes affect future offers only. Deadlines and
claim decisions use database time. Cron may add up to the next minute plus runtime,
backlog and polling delays; claim validity does not depend on timely scheduling.

## Validation

```sh
npm run lint
npm run typecheck
npm test
npm run test:db
npm run build
npx playwright install chromium
npm run test:e2e
```

Live database/browser tests use an authorized confirmed account through `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD` in ignored `.env.local`. Constraint assertions roll back; transactional queue/browser tests create uniquely named launches and delete only their own scoped data. They never create or delete live Auth users. Never use an arbitrary production account or point `TEST_DATABASE_URL` at a hosted database.

Run deterministic SQL tests in an isolated development/test database without an
active admission schedule. After installation, pause only that project's
`nextin-admission` job in Dashboard → Integrations → Cron before the SQL suite,
then re-enable and verify it afterward, or use disposable PostgreSQL. A real worker
can legitimately change a fixture while its pre-processing state is being asserted.
Never reset/truncate the project or disable unrelated jobs. The reported live SQL
regression ran before activation; offline Cron expiry was tested separately through
read-only observation and scoped cleanup.

Playwright owns a production server on port 3100 with a matching canonical origin. It checks desktop/mobile Chromium, 320px overflow, accessibility, protected routes, session/logout, launch management, real PNG downloads and metadata. Visitors exercise joining/retries, persistence, all themes, actual offers/countdowns/claims/expiry/confirmation, pause/resume/close, capacity edits, offline recovery, expired-session privacy and six owner metrics. Credential-bearing traces/videos are disabled and screenshot emails masked. Build before browser tests. Reports use ignored `playwright-report/` and `test-results/`.

CI uses disposable PostgreSQL 17 with a small provider-schema fixture, applies real migrations, and tests constraints/RLS, concurrent joining/admission/claims, FIFO, expiry/capacity reuse, rollback/recovery, authorization, capacity reduction, isolation guards, metrics, checksums, public pages and PNGs. It does not simulate hosted Supabase Auth. Live tests skip without explicit credentials; synthetic visitors are restricted to disposable CI. Each checkpoint is checked, committed, pushed and gated on its exact SHA's required CI before further development. Merging requires user approval.

## Remaining setup and limitations

Local Supabase/database configuration is verified. Receiving and clicking a real default-template confirmation email still needs mailbox testing; secure PKCE callback success/failure has automated coverage. Cross-browser confirmation can verify email without automatic login; normal password sign-in remains available.

Hosting requires actual Vercel environment values, full PEM CA as server-only `DATABASE_SSL_CA`, HTTPS `APP_URL`, and matching Supabase Site URL/callback allowlist. Local setup does not constitute a deployed release. Verify provider delivery limits and production SMTP before opening signup to real users.

The waiting room polls every 10 seconds while visible and refreshes on focus/reconnection. No wait-time estimates, progress percentages, or invitations are fabricated. This is correctness coverage, not a load benchmark or full cross-browser certification.

Day 4 admission is implemented; [the handoff](docs/DAY_4.md) records migrations,
invariants, executed tests, all checkpoint SHAs/CI outcomes and scheduling limits.
Next work is measured load testing, release hardening and actual hosting setup.
No Redis, WebSockets, Stripe, or public SDK has been introduced.
