# Nextin architecture

Status: Day 2 in progress. Product and engineering requirements live in `MASTER_SPEC.md` and `../AGENTS.md`. Day 1 marketing is preserved. Verified SSR authentication, signup/signin/logout, and protected organizer layouts are implemented. Database and launch/share journeys follow in separate checkpoints. Admission operations remain future work.

## Current project

Next.js 16.4.0 App Router, React / React DOM 19.3.0, strict TypeScript 5.9.3, Tailwind CSS 4.3.3 with its existing Turbopack loader, and ESLint 9.39.5. Node 22.13.1 and npm 10.9.2 were verified locally. The lockfile records exact dependency versions. Preserve the existing Cache Components and Partial Prefetching configuration.

Day 1 provides server-rendered marketing, reusable native button/link and typography primitives, explicit dark/light theme tokens, Nextin metadata, placeholder destinations, and automated checks. Radix will be introduced when a complex accessible widget needs it; Motion when an interaction requires it. Native controls and CSS hover/focus states suffice today.

## File structure

```text
src/
  app/
    layout.tsx                 # Fonts, metadata, skip link, shared shell
    globals.css                # Tokens, explicit themes, responsive styles
    (marketing)/              # Unchanged dark homepage and marketing shell
    (auth)/                   # Light login/signup forms and server actions
    dashboard/                # Protected light organizer workspace
      drops/new/
      drops/[id]/
      drops/[id]/share/
    d/[slug]/                 # Public launch and status placeholders
      status/
    not-found.tsx             # Return path for unknown routes
  components/
    site-shell.tsx
    route-placeholder.tsx
    ui/button.tsx
    ui/typography.tsx
tests/
  unit/                       # Vitest + React Testing Library
  e2e/                        # Playwright desktop/mobile + axe
.github/workflows/ci.yml
```

Add modules only when implementing their feature:

```text
src/lib/auth/                 # Supabase browser/server clients, verified user
src/server/db/                # Server-only Drizzle client and schema
src/server/drops/             # Organizer validation and ownership
src/server/admission/         # Queue, allocation, expiration, claims
src/server/share/             # ImageResponse templates and font loading
src/app/api/                  # Thin authenticated Route Handlers
drizzle/                      # Reviewed, version-controlled SQL migrations
tests/integration/            # Real PostgreSQL correctness/concurrency tests
tests/load/                   # k6 workloads and measured reports
```

## Backend boundaries

### Implemented SSR authentication foundation

`@supabase/ssr` creates a fresh cookie-backed client per request. Next.js 16 `src/proxy.ts` refreshes/verifies tokens on auth and organizer routes and forwards refreshed cookies to the request and response. It preserves the SDK's no-cache headers and never places sessions in shared caches. Sensitive server entry points call `getUser()` to validate identity and current email confirmation against Auth; `getSession()` is not an authorization source. Cookie writes in actions/callbacks are required to succeed. Read-only Server Components rely on Proxy for persistence.

The default Supabase confirmation email is supported using PKCE: signup will supply a canonical `/auth/callback` redirect, and that callback exchanges the code, verifies the user, and redirects only to an allowed internal dashboard path. Request hosts are not trusted as canonical origins. Invalid, expired, replayed, or missing-verifier callbacks return a sign-in error. No custom email template or service-role key is assumed. See `SUPABASE_SETUP.md`.

Use a modular monolith deployed to Vercel. Next.js Server Components read authorized data; Route Handlers validate mutations, resolve identity, and call server-only domain functions. Supabase supplies Auth, PostgreSQL, and Storage. Drizzle manages schema and migrations. Supabase Cron will expire offers using the same transactional rules as user requests. No Redis, WebSockets, payment provider, or separate queue service is needed for v0.1.

Sensitive modules must import `server-only`. Never send database credentials, service-role keys, or participant email addresses to the client. Use Supabase's verified server identity, enforce ownership on every organizer operation, and enforce visitor identity on queue status and claims. Route visibility is not authorization. Apply RLS to client-accessible tables; an elevated server connection requires explicit authorization in each domain entry point. Auth/session/claim responses must not enter shared caches. Any caching of public launch information must exclude personal state and invalidate on publish/pause/close.

## Proposed API contract (not implemented)

Editing/publication adds owner-only `GET/PATCH /api/drops/[id]` with the same configuration payload and `POST /api/drops/[id]/publish|pause|close`. These POSTs have no body. Publish also resumes a paused launch; repeated publish/pause/close is idempotent when already in that state. Ended launches cannot resume or edit. Published slugs are stable; editing other configuration remains allowed and recalculates scheduled/live from database time. Updates and state transitions lock the owned drop row first. A scheduled launch is displayed as live once database time reaches `starts_at`; no admission is allocated. The public `/d/[slug]` Server Component reads only published title/description/slug/capacity/time/theme/status. Missing or draft slugs return a concealed 404.

Day 2 creation implements `GET /api/drops` (own launches) and `POST /api/drops` (create a draft). POST JSON is `{title, description, slug, capacity, startsAt, visualTheme}`; `startsAt` is an ISO date with explicit offset and capacity is an integer. Owner and status are derived server-side. Browser form times are converted from the organizer's local timezone to an ISO UTC instant. Successful responses contain `{drop}` or `{drops}` with no owner/email columns. Errors contain `{error, fieldErrors?}`: 401 unauthenticated, 403 wrong/missing Origin, 400 invalid input, 409 occupied slug, 503 unavailable database. Mutation Origin must match configured `APP_URL`; responses are private/no-store. No client-supplied identity is accepted. This API grows in the subsequent editing/publication checkpoint.

| Method     | Route                             | Authorization and purpose                                              |
| ---------- | --------------------------------- | ---------------------------------------------------------------------- |
| GET        | `/auth/callback`                  | Validate the Supabase callback; allow only approved internal redirects |
| GET, POST  | `/api/drops`                      | Verified organizer; list own launches or create a draft                |
| GET, PATCH | `/api/drops/[id]`                 | Owner only; read/update launch configuration                           |
| POST       | `/api/drops/[id]/publish`         | Owner only; validate draft before publication                          |
| POST       | `/api/drops/[id]/pause`           | Owner only; stop new admission                                         |
| POST       | `/api/drops/[id]/close`           | Owner only; close launch                                               |
| GET        | `/api/drops/[id]/stats`           | Owner only; authoritative database counts                              |
| GET        | `/api/public/drops/[slug]`        | Published public launch information only                               |
| POST       | `/api/public/drops/[slug]/join`   | Verified visitor; idempotent queue join                                |
| GET        | `/api/public/drops/[slug]/status` | Verified visitor; their entry/offer/claim only                         |
| POST       | `/api/offers/[id]/claim`          | Verified offer recipient; transactional, idempotent claim              |
| GET        | `/api/drops/[id]/share`           | Owner only; downloadable 1200 × 630 PNG                                |

Public launch OG images use `/d/[slug]/opengraph-image.tsx` and contain publishable, stable launch details. Allocation and expiration are internal domain operations, not anonymous HTTP endpoints. Final payload/error schemas will be specified with each feature before implementing these routes. Mutations must validate input and same-origin requests, and must derive the acting user from the session rather than request fields. Authentication failures return 401, unauthorized access 403 or a consistent concealment 404, validation errors 400, and conflicting state transitions 409.

## Database and transactional correctness

Day 2 now has versioned `drops` migrations, linked to existing Supabase Auth users, with owner-only RLS, globally unique slugs, positive integer capacity, timezone-aware dates, and all five launch states/three themes. PostgreSQL maintains update timestamps. Anonymous Data API table access is revoked; upcoming public pages use an explicit published-only server projection. The lazy server-only Postgres.js/Drizzle connection verifies the supplied CA and hostname, disables prepared statements for pooling, and caps each process at five connections. The sequence counter and admission tables are deliberately deferred to Day 3. See [migration review](MIGRATIONS.md).

Core tables: `drops`, `queue_entries`, `admission_offers`, `claims`, with the fields defined in the master spec. Add foreign keys, positive-capacity and valid-status checks, unique slugs, and indexes for owner lookups, FIFO waiting entries, active offers, and expiration scans.

- `UNIQUE(drop_id, visitor_id)` prevents duplicate queue entries.
- `UNIQUE(drop_id, entry_number)` preserves assigned positions.
- Unique claim `offer_id`, `entry_id`, and `reference_code` prevent duplicate entitlements.
- A partial unique index prevents multiple active offers for the same entry.
- Composite foreign keys must prevent offers/claims from referencing entries from a different drop.

All capacity-affecting operations acquire the same drop-row lock (`SELECT ... FOR UPDATE`) first and use a consistent lock order. Under that lock, check the server's current time, expire stale offers, and compute authoritative active offers plus confirmed claims. Allocate only remaining capacity, in `entry_number` order. Cron cleanup is an efficiency mechanism; correctness never depends on it running on time.

Queue joins lock the drop, return an existing entry on retry, then assign/increment `next_entry_number` and insert in a single transaction. Lock serialization defines committed admission order; browser timestamps never define fairness. Rolled-back joins do not leave partial entries.

Claims lock the drop before the offer/entry, verify the visitor and unexpired offer against database time at the guarded transition, insert a claim, and update the offer and entry atomically. A claim retry returns the existing authorized claim. An expired offer cannot confirm, even if expiration cleanup has not run. Capacity changes, pauses, and closes use the same lock and explicit transition rules; never reduce capacity below occupied spots. Multirow correctness requires transactions, not only check constraints.

The implementation must test conflicting joins, final-slot claims, claim-versus-expiration races, retries, rollback, and authorization using a real isolated PostgreSQL database. Unit mocks cannot establish these invariants.

## Design and accessibility

Geist Sans for interface text, Instrument Serif for editorial emphasis, Geist Mono for technical labels. Fonts use `next/font`, self-hosted in the generated app. CSS variables provide semantic colors, spacing, width, radius, and interaction duration. Marketing stays `#0D0D0E`; app previews use `#FAFAF9`. Explicit `data-theme` scopes take precedence over OS preferences.

Use server rendering by default and client components only for stateful interaction. Preserve semantic headings, native links/buttons, visible keyboard focus, a skip link, reduced-motion preferences, and readable contrast. No fabricated metrics, testimonials, or interactive admissions appear in Day 1.

## Validation and delivery

`npm run lint`, `npm run typecheck` (Next route type generation + TypeScript), `npm test`, `npm run build`, then `npm run test:e2e`. CI runs the same sequence on pushes to feature/fix/chore branches and PRs to main, and uploads browser reports. Playwright checks desktop and mobile Chromium, 320px overflow, route navigation, keyboard access, and axe accessibility. Screenshots are generated for visual review. This is a layout/accessibility foundation, not a performance benchmark or full browser compatibility certification.

Next: database schema and Drizzle migrations. Dashboard routes require a verified organizer; each forthcoming data query and mutation also authorizes independently. Public launch routes remain placeholders until the publication checkpoint. Playwright owns a production server on port 3100, with a matching test-only canonical origin; the development preview and configured email callback remain on port 3000. Live auth tests disable traces, screenshots, and video and sanitize failure messages.

## External setup for later days

Day 1 needs no application secrets. Before authentication/database implementation, provision a Supabase project and provide its actual URL, publishable key (or legacy anon key), and server-only PostgreSQL connection URL through local/Vercel environment configuration. Configure Auth Site URL and redirect allowlists for localhost and the real deployment hostname. Select a migration-capable database connection and a runtime connection compatible with Vercel's connection pooling. Never invent project IDs, keys, passwords, or production URLs.

Vercel deployment, Supabase Cron/Storage setup, SMTP settings if needed, and GitHub branch-protection rules require the corresponding account access/configuration. Set secrets in the provider interfaces, not source control. PostgreSQL integration CI will need a disposable database when backend tests are introduced. Deployment is outside Day 1.
# Day 2 share images

`GET /api/drops/[id]/share` verifies identity and ownership independently and returns a private, uncached 1200 × 630 PNG. Drafts are previewable only here. `?download=1` adds an attachment filename derived from the validated slug.

The optional `theme=minimal|editorial|poster` query selects a private preview/download template; invalid values return 400. This choice does not mutate the launch. The public image always uses the launch's saved `visual_theme`, edited through the authorized launch form.

`GET /d/[slug]/opengraph-image` uses the same published-only projection as the public launch page; missing launches and drafts return 404. Public page metadata explicitly supplies canonical, Open Graph, and Twitter URLs using trusted `APP_URL`. The endpoint is a normal Route Handler so dynamic image metadata does not propagate into the future status page. Both paths use [Next.js ImageResponse](https://nextjs.org/docs/app/api-reference/functions/image-response) and locally bundled licensed static fonts. Image generation requires no external service, storage bucket, privileged Auth key, or queue statistics.
