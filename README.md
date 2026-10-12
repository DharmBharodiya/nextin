# Nextin

The launch layer for what’s next. A minimalist launch platform for developers and independent makers.

Day 2 implements Supabase SSR authentication, owner-authorized launch creation/editing/publication, public launch pages, and a branded share-card studio. The Day 1 homepage and design foundation are preserved. Queue joining, admission, claims, and live statistics are Day 3 work, clearly marked in the UI.

Product scope: [Master spec](docs/MASTER_SPEC.md). Implementation: [Architecture](docs/ARCHITECTURE.md). Workflow: [AGENTS.md](AGENTS.md). Checkpoints: [Day 2](docs/DAY_2.md).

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

Drafts and organizer identifiers never enter public pages or public images. Private previews require ownership. Planned capacity is configuration, not a remaining-spots metric.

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

Live database/browser tests use an authorized confirmed organizer through `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD` in ignored `.env.local`. Database assertions roll back rows; browser tests create uniquely named launches and delete only their own scoped data. Never use an arbitrary production account or point `TEST_DATABASE_URL` at a hosted database.

Playwright owns a production server on port 3100 with a matching canonical origin. It checks desktop/mobile Chromium, 320px overflow, accessibility, protected routes, session/logout, launch management, real PNG downloads, and public metadata. Live organizer tests disable credential-bearing traces/videos and mask email in screenshots. Build before browser tests. Reports use ignored `playwright-report/` and `test-results/`.

CI uses disposable PostgreSQL 17 with a small provider-schema fixture, applies real migrations, and tests constraints/RLS, checksums, public pages, and PNGs. It does not simulate hosted Supabase Auth. Live organizer tests skip when explicit credentials are absent. Commits are checked and pushed incrementally; merging requires review and passing CI.

## Remaining setup and limitations

Local Supabase/database configuration is verified. Receiving and clicking a real default-template confirmation email still needs mailbox testing; secure PKCE callback success/failure has automated coverage. Cross-browser confirmation can verify email without automatic login; normal password sign-in remains available.

Hosting requires actual Vercel environment values, full PEM CA as server-only `DATABASE_SSL_CA`, HTTPS `APP_URL`, and matching Supabase Site URL/callback allowlist. Local setup does not constitute a deployed release. Verify provider delivery limits and production SMTP before opening signup to real users.

Next: verified visitor identity and transactional FIFO queue joining, followed by offers/claims and real database concurrency tests. No queue engine or additional service is included in Day 2.
