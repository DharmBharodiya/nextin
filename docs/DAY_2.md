# Day 2 checkpoints

Branch: `feat/launch-builder`, based on merged Day 1 commit `0914e26`.

Preserve the Day 1 homepage and design primitives. Keep all Day 3 admission, queue, and claim operations out of this phase. A planned capacity is launch configuration, not a live remaining-spots counter.

| Checkpoint            | Independently testable result                                                        | Conventional commit scope                          |
| --------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Workflow and setup    | Permanent incremental rules, configuration instructions; Day 1 baseline checks       | `docs: establish incremental Day 2 checkpoints`    |
| SSR auth foundation   | Cookie adapters, verified server identity, session refresh, safe callbacks/redirects | `feat(auth): add verified Supabase SSR sessions`   |
| Authentication UI     | Signup, signin, verification notices, logout, dashboard protection                   | `feat(auth): add organizer authentication flow`    |
| PostgreSQL foundation | Versioned drops schema, constraints, RLS, database ownership tests                   | `feat(db): add owned launch schema and migrations` |
| Draft creation        | Validated launch form, owner-bound insertion, dashboard listing/empty state          | `feat(drops): add draft creation and launch list`  |
| Launch publication    | Owner editing, publication, public-only data, timezone-safe countdown                | `feat(drops): add editing and public launch pages` |
| Share-card studio     | Actual branded PNG, preview/download, public link, OG/Twitter metadata               | `feat(share): add dynamic launch share cards`      |
| Additional themes     | Minimal, Editorial, Poster with verified rendering                                   | `feat(share): add editorial and poster themes`     |
| Integration           | Authenticated launch/share journey, responsive QA, final documentation               | `test: verify Day 2 organizer and public journeys` |

For every completed checkpoint: run relevant checks, review the diff/status, stage only its files, create a conventional commit, and push it before starting the next checkpoint. Full lint/type/unit/integration/build/browser checks run at integration milestones. Missing external configuration is reported explicitly and never replaced with fabricated credentials or fake working data.

## Configuration dependency

Supabase configuration was absent at the start of Day 2. The user has now created a new empty project, supplied `.env.local`, configured email/password authentication and confirmation, and authorized applying migrations after inspection and explanation. Use the default confirmation template and secure PKCE callback. See [Supabase setup](SUPABASE_SETUP.md) and the empty `.env.example`.

## Completion results

The Day 2 organizer flow is implemented: signup/signin, default-template PKCE confirmation callback, verified persistent session/logout, protected dashboard, draft creation/editing/publication, pause/resume/end, public launch/countdown, and Minimal/Editorial/Poster PNG preview/download/copy-link/social metadata. Day 1 marketing is preserved. No Day 3 queue, admission, claim, Redis, or invented metrics were added.

Final local checks: lint, typecheck, 69 unit tests, three live PostgreSQL integration tests, production build, and all 18 desktop/mobile production browser tests passed. Browser coverage includes the authorized confirmed organizer and actual database creation; all scoped test launches were cleaned up. Builder/public/studio screenshots and actual PNG outputs were visually reviewed. Session-pooler TLS verifies certificate and hostname with both local-file and hosted-PEM CA options. Three migrations are applied, checksums match, and none are pending.

GitHub CI for [`baeaf67`](https://github.com/DharmBharodiya/nextin/actions/runs/38202882881) passed every step, including disposable PostgreSQL migration/RLS/constraint tests, checksum validation, build, and public browser/PNG coverage. CI skips live organizer tests without hosted credentials; those were executed locally. Earlier CI failures were diagnosed and fixed before completion. The final documentation push triggers a new run; its result is reported in the completion message.

Known limitations: receiving/clicking a real default-template confirmation email still requires mailbox participation; PKCE callback paths have automated coverage. Hosting requires actual Vercel values, HTTPS origin/callback configuration, and server-only PEM CA. Browser coverage is Chromium. The production dependency audit has zero advisories; the complete audit reports nine development-only findings (five high, four moderate) in lint/migration tooling. Breaking dependency downgrades were not introduced; review those tools before release. No performance benchmark is claimed.

Ready for Day 3: verified visitor identity, durable FIFO join/sequence migration, owner-aware domain boundaries, and real PostgreSQL integration infrastructure. Admission and claims remain separate subsequent work with transactional capacity/concurrency tests.

## Changed files by responsibility

- Workflow/configuration: `AGENTS.md`, `.env.example`, `.gitignore`, `.gitattributes`, `package.json`/lockfile, Next.js/Vitest/Playwright/Drizzle configuration, and `.github/workflows/ci.yml`.
- Auth: `src/lib/auth/*`, `src/proxy.ts`, `src/app/(auth)/*`, `src/app/auth/callback/route.ts`, `src/components/auth/*`; root/marketing layouts split without changing homepage content.
- Database: `src/server/db/*`, `src/lib/database-config.ts`, `scripts/*`, `drizzle/0000_grey_bruce_banner.sql`, `0001_drop-timestamps.sql`, `0002_server-authorized-writes.sql`, snapshots/journal.
- Launch flow: `src/lib/drops.ts`, `src/lib/countdown.ts`, `src/server/config.ts`, `src/server/http.ts`, `src/server/drops/service.ts`, `src/app/api/drops/*`, `src/app/dashboard/*`, `src/app/d/[slug]/page.tsx`, `src/components/drops/*`, and additive `globals.css` styles.
- Share images: `src/server/share/image.tsx`, private `/api/drops/[id]/share`, public `/d/[slug]/opengraph-image`, protected share page/studio, and licensed `assets/fonts/*`.
- Verification: `tests/unit/*`, `tests/integration/drops.test.mjs`, `tests/e2e/*`, and sanitized diagnostics helper.
- Documentation: `README.md`, `docs/ARCHITECTURE.md`, `docs/DAY_2.md`, `docs/MIGRATIONS.md`, and `docs/SUPABASE_SETUP.md`.

## Pushed checkpoint commits

| Commit    | Checkpoint                                            |
| --------- | ----------------------------------------------------- |
| `97c4bad` | Permanent incremental workflow and Day 2 setup        |
| `327ff7a` | Verified Supabase SSR session foundation              |
| `c67bf88` | Organizer authentication UI and protection            |
| `123ce56` | Owned drops schema and initial migrations             |
| `177869d` | Draft creation and dashboard list                     |
| `f3242fd` | Launch editing, publication, public pages             |
| `c935999` | Real branded PNG renderer                             |
| `87ec039` | Protected studio, download, social metadata           |
| `816725f` | Minimal, Editorial, Poster themes                     |
| `b43589d` | Server-only mutation privileges                       |
| `612ed0b` | Applied SQL checksum verification and LF preservation |
| `f7d6cc5` | Verified TLS for hosted environments                  |
| `7f57dfb` | Public-page/PNG CI integration coverage               |
| `baeaf67` | PostgreSQL test parser compatibility fix              |

The final documentation commit hash is reported in the completion message. All commits stay on `feat/launch-builder`; main was not merged or force-pushed.

## Progress log

CI compatibility fix: authenticated GitHub inspection found the disposable database timestamp test failing because Drizzle installs string timestamp parsers, while its earlier live path used Date values. Assertions now normalize both representations and verify the update trigger directly with PostgreSQL transaction time. Live tests also exercise the Drizzle-installed parsers. This changes test portability, not the schema or application behavior. All three live database checks and lint passed; GitHub CI is checked again after pushing.

Public integration checkpoint: a dedicated anonymous public-page/PNG browser test now runs with the authorized organizer locally or the guarded localhost PostgreSQL fixture in CI. It checks crawler-visible social metadata, actual PNG dimensions/signature, UTC date, planned capacity, draft concealment, axe accessibility, and 320px overflow. Live desktop/mobile runs passed, with both fixture launches removed per run. CI also verifies migration checksums. Lint and typecheck passed; the CI-only provider fixture is distinguished from live Auth verification.

Hosted TLS checkpoint: runtime and CLI share one verified TLS configuration. `DATABASE_SSL_CA` accepts the full server-only PEM certificate on a deployment host, while the existing ignored local certificate path remains supported. Three tests cover default verification, hosted PEM precedence, local file parsing, and invalid-certificate rejection. The actual Supabase session pooler accepted the environment-based CA with certificate/hostname verification enabled. Lint, typecheck, 69 unit tests, and production build passed. No production hostname or credentials were fabricated.

Authorization hardening checkpoint: reviewed and applied `0002_server-authorized-writes.sql`, preserving owner-only RLS reads but removing direct authenticated/anonymous Data API write grants. This makes Nextin's state/URL rules mandatory through verified server routes. The CA and verified session-pooler connection were rechecked. Lint, three real PostgreSQL integration tests, and two complete live desktop/mobile launch/share journeys passed after the migration. No Auth records changed; test inserts were rolled back or scoped and deleted.

Themes checkpoint: Minimal uses warm Geist typography with Instrument Serif brand emphasis; Editorial gives the launch title expressive Instrument Serif; Poster uses the approved dark palette. The studio previews/downloads any theme, while public images follow the saved launch theme. Nine actual PNG renders cover normal, maximum-length, and unbroken titles across all themes; visual inspection caught and fixed long-word overflow. Lint, typecheck, 66 unit tests, and production build passed. Live desktop/mobile tests verify theme switching, rendering, and downloads with scoped test cleanup.

Share-studio checkpoint: owner-protected live PNG preview and download, draft-aware copy-link action, and published-only public image endpoint with explicit Open Graph/Twitter metadata. The explicit Route Handler avoids inherited dynamic image metadata on the Day 3 status placeholder under Cache Components. Production font traces include all three bundled fonts. Lint, typecheck, 58 unit tests, and production build passed. Two live desktop/mobile organizer journeys passed preview, PNG download/signature/dimensions, public metadata/image, draft-image rejection, accessibility, and scoped cleanup. Studio screenshots were reviewed in both sizes.

PNG renderer checkpoint: bundled licensed static Geist Sans, Geist Mono, and Instrument Serif fonts; a real server-rendered 1200 × 630 editorial image with launch title, planned capacity, UTC date, and Nextin branding. Actual PNG signature/dimensions and normal/maximum-length title rendering passed; both generated images were visually reviewed. Lint, typecheck, and 53 unit tests passed. The protected studio and public social-image routes follow separately.

Editing/publication checkpoint: owner-authorized reads and transactional edits/state transitions; draft-only slug editing, stable published URLs, publish/pause/resume/end controls, clipboard copy with manual fallback, and published-only public pages. Countdown uses an explicitly decoded database epoch snapshot and the UTC start instant; it allocates no invitations. Unique form IDs fix label associations across Next.js preserved routes. Lint, typecheck, 51 unit tests, production build, and 16 production browser tests passed. Two additional live runs confirmed anonymous public desktop/mobile views, axe accessibility, and 320px overflow checks. Builder/public screenshots were reviewed; organizer screenshots mask the test email. All created live test launches were removed, with cleanup count verified. Share-card rendering is the next checkpoint.

Draft creation checkpoint: validated native launch builder, authenticated create/list API, verified owner binding, and flat dashboard launch rows/empty state. Lint, typecheck, 45 unit tests, production build, and 16 production desktop/mobile browser tests passed. The live confirmed organizer created real drafts in both projects, saw them in the dashboard, and received 409 for duplicate slugs. Each uniquely named test launch was deleted using its exact slug and test owner. The first browser attempt used the previous build and timed out looking for the new form; it was discarded and rerun after the correct production build. Editing/publication and public draft concealment follow next.

Workflow/setup checkpoint: Day 1 baseline lint, typecheck, 5 unit tests, production build, and 8 desktop/mobile Playwright tests passed. `.env.local` remains ignored. Subsequent checkpoint results and commit hashes are reported as work completes. Final completion must distinguish local/unit/fixture tests from live Supabase and database verification.

SSR foundation checkpoint: live Supabase Auth settings are reachable; email/password is enabled and confirmation is required. Lint, typecheck, 24 unit tests, and production build passed. Tests cover verified identity, unsafe redirect rejection, cookie persistence/cache headers, and default-template PKCE callback success/failure with isolated client mocks. Live user signup/confirmation has not yet been exercised.

Authentication UI checkpoint: signup, signin, verification recovery, logout, protected dashboard routes, and light editorial auth/workspace layouts. Marketing homepage content is unchanged, moved to its own route group. Lint, typecheck, 30 unit tests, production build, and 14 production-server desktop/mobile browser tests passed, including actual confirmed-account sign-in, session persistence after reload, logout, and anonymous protection. Production tests use port 3100 so they cannot silently reuse a development server. Auth tests omit credential-bearing artifacts. Default-email PKCE callback behavior has unit coverage; receiving and clicking a real confirmation email still needs mailbox participation.

PostgreSQL foundation checkpoint: both reviewed migrations applied to the authorized new Supabase database. The supplied CA is readable, currently valid, and a CA certificate; session-pooler connectivity succeeds with certificate and hostname verification enabled. The original certificate download is preserved and copied to the configured ignored filename. Three live PostgreSQL integration tests passed: defaults/UTC/timestamp updates, constraints/uniqueness/foreign keys, and owner/other-organizer/anonymous RLS. Every test launch was rolled back. Lint, typecheck, 31 unit tests, and production build passed; the production dependency audit reports zero vulnerabilities. CI has a disposable PostgreSQL service and a minimal provider fixture; it does not require hosted-project secrets. Pooler backend `pg_stat_ssl` describes a different socket from the verified application-to-pooler TLS connection.
