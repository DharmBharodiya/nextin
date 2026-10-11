# Nextin

The launch layer for what’s next. A minimalist hosted-launch platform for developers and independent makers.

## Day 1 status

The responsive editorial homepage, dark/light design tokens, Geist Sans / Instrument Serif / Geist Mono, shared layout, reusable typography and button primitives, and future route placeholders are implemented. All preview routes explain that authentication, queues, and invitations are not available yet. No backend engine or fabricated metrics are included.

Product scope: [Master spec](docs/MASTER_SPEC.md). Backend plan and file structure: [Architecture](docs/ARCHITECTURE.md). Working rules: [AGENTS.md](AGENTS.md).

## Local development

Use Node 22.13.1 (see `.nvmrc`) and npm 10.9.2, or a compatible newer Node 22 release.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. On Windows with PowerShell execution policies blocking `npm.ps1`, use `npm.cmd` and `npx.cmd`.

No Supabase credentials are needed for Day 1. Fonts are served by Next.js; `next/font/google` downloads the source fonts during build, so a first build needs access to Google Fonts.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

`typecheck` generates Next.js route types before running strict TypeScript validation. Vitest covers native button behavior, link/heading semantics, and honest placeholder navigation. Playwright starts the production server and checks desktop/mobile layouts, 320px overflow, keyboard navigation, accessibility, and future route destinations. Run the build before browser tests.

Browser reports and full-page screenshots are generated in ignored `playwright-report/` and `test-results/` folders. GitHub Actions runs all checks and uploads those artifacts. Linux may need `npx playwright install --with-deps chromium` as used in CI.

## Routes

`/` is the marketing homepage. `/login`, `/dashboard`, `/dashboard/drops/new`, `/dashboard/drops/[id]`, `/dashboard/drops/[id]/share`, `/d/[slug]`, and `/d/[slug]/status` are explicit previews. They store no data and grant no access. Future backend routes are documented, not implemented.

## Next step

Implement Supabase Auth and server-side organizer authorization, then the PostgreSQL schema and Drizzle migrations. External setup and security boundaries are documented in `docs/ARCHITECTURE.md`. Provide actual provider configuration before those features; keep `.env.local` and credentials out of Git.
