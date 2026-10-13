# Nextin

The launch layer for what’s next. A minimalist launch platform for developers and independent makers.

Nextin supports Supabase SSR authentication, owner-authorized launch management, public launch pages, and branded share cards. Day 3 adds verified visitor identity, a persistent transactional FIFO queue, the waiting room, and real organizer queue counts. The existing design is preserved. Invitation offers and claims remain Day 4 work.

Product scope: [Master spec](docs/MASTER_SPEC.md). Implementation: [Architecture](docs/ARCHITECTURE.md). Design: [Design system](docs/DESIGN_SYSTEM.md). Workflow: [AGENTS.md](AGENTS.md). Checkpoints: [Day 2](docs/DAY_2.md), [Day 3](docs/DAY_3.md).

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

## Working flow

1. Sign up and confirm your email in the original browser, or sign in with an already confirmed account.
2. Create a launch at `/dashboard/drops/new`. Local launch time is stored as a UTC instant.
3. Save a draft, edit it from the dashboard, then publish. Published URLs stay stable.
4. Visit `/d/[slug]`, copy its public URL, or pause/resume/end the launch.
5. Open `/dashboard/drops/[id]/share`, preview Minimal/Editorial/Poster, and download a real 1200 × 630 PNG. Public social previews use the saved launch theme.
6. As a visitor, enter `/d/[slug]/status`, sign in with a verified email, and join once the launch opens. Refreshing or retrying retains the same saved queue number.
7. As the organizer, view actual total/waiting counts in the dashboard and refresh them in launch management. Pausing closes new joins and retains existing entries.

Drafts and organizer identifiers never enter public pages or public images. Private previews and organizer counts require ownership. Visitor status exposes only that verified account's entry. Planned capacity is configuration, not a remaining-spots metric or queue-length limit. Joining does not allocate an invitation.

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

Playwright owns a production server on port 3100 with a matching canonical origin. It checks desktop/mobile Chromium, 320px overflow, accessibility, protected routes, session/logout, launch management, real PNG downloads, and public metadata. Visitor coverage includes real joining/retries, persistence, all saved themes, pause/resume, offline recovery, expired-session privacy, and organizer counts. Live tests disable credential-bearing traces/videos and mask organizer email in screenshots. Build before browser tests. Reports use ignored `playwright-report/` and `test-results/`.

CI uses disposable PostgreSQL 17 with a small provider-schema fixture, applies real migrations, and tests constraints/RLS, concurrent duplicate and distinct-visitor joins, FIFO persistence, rollback, authorization, checksums, public pages, and PNGs. It does not simulate hosted Supabase Auth. Live account tests skip when explicit credentials are absent; distinct synthetic-visitor tests run only in disposable CI PostgreSQL. Each small checkpoint is checked, committed, pushed, and gated on the exact SHA's required CI job before further feature development. Merging requires user approval.

## Remaining setup and limitations

Local Supabase/database configuration is verified. Receiving and clicking a real default-template confirmation email still needs mailbox testing; secure PKCE callback success/failure has automated coverage. Cross-browser confirmation can verify email without automatic login; normal password sign-in remains available.

Hosting requires actual Vercel environment values, full PEM CA as server-only `DATABASE_SSL_CA`, HTTPS `APP_URL`, and matching Supabase Site URL/callback allowlist. Local setup does not constitute a deployed release. Verify provider delivery limits and production SMTP before opening signup to real users.

The waiting room polls every 10 seconds while visible and refreshes on focus/reconnection. No wait-time estimates, progress percentages, or invitations are fabricated. This is correctness coverage, not a load benchmark or full cross-browser certification.

Next: Day 4 admission offers, expiration, and idempotent claims with transactional capacity protection and competing-claim tests. No Redis, WebSockets, Stripe, or public SDK has been introduced.
