# NEXTIN — Master Product & Engineering Specification

**Product:** Nextin  
**Release:** v0.1  
**Development target:** 7-day MVP  
**Product category:** Launch infrastructure and limited-access admission platform

## 1. Product vision

Nextin helps developers, indie hackers, founders, and creators launch products with limited access.

Organizers create branded launches, specify how many invitations are available, and share a public link. Visitors join a queue, receive time-limited offers, and claim invitations.

Nextin handles queue ordering, allocation, reservation correctness, and launch visibility.

**Brand promise:** The launch layer for what's next.

**Marketing headline:** Everybody wants in. _We keep it fair._

The first release focuses exclusively on free beta-access invitations. It is not a payment platform, ticket marketplace, or general-purpose traffic-protection system.

## 2. Primary user journeys

### Organizer

1. Sign in securely.
2. Create a launch with a name, description, slug, start time, capacity, and visual theme.
3. Preview and publish a public launch page.
4. Generate and download a branded social share card.
5. Copy the public launch URL and share it.
6. View total participants, waiting visitors, active offers, confirmed claims, and remaining spots.
7. Pause or close a launch.

### Visitor

1. Open a public launch link.
2. See the product identity, launch time, and available invitation information.
3. Verify identity using email authentication.
4. Join the queue without creating duplicate entries.
5. Receive a persistent queue position and current status.
6. When admitted, receive an expiring invitation offer.
7. Claim the invitation.
8. See a confirmation screen and retain proof of the claim.

## 3. MVP feature requirements

**P0 — Must work before release**

- Organizer authentication
- Create, edit, publish, and manage launches
- Public launch pages
- Responsive countdown and waiting-room UI
- Verified queue joining
- Durable FIFO ordering
- Duplicate entry prevention
- Transactional allocation of limited invitations
- Expiring offers and safe capacity reuse
- Idempotent claims
- Basic launch statistics
- Dynamic Open Graph share images
- Downloadable branded PNG share cards
- Automated concurrency and correctness tests
- GitHub CI and deployed application

**P1 — Add if time permits**

- Additional branded share-card templates
- Improved dashboard visualization
- Email notifications
- Rate limiting and basic bot mitigation
- Exportable confirmed participant list
- Additional browser tests and launch presets

**Not part of the seven-day MVP**

- Public npm SDK
- Full third-party waiting-room protection
- Redis-based queue optimization
- Paid tickets or Stripe integration
- Discord/GitHub fulfillment
- WebSockets
- Multi-organization collaboration
- Referral systems and lotteries
- Multi-region distributed infrastructure

## 4. Technology stack

- Next.js App Router, React, TypeScript
- Tailwind CSS and accessible Radix primitives
- Motion for restrained microinteractions
- Supabase Auth, PostgreSQL, and Storage
- Drizzle ORM and SQL migrations
- Next.js Route Handlers
- PostgreSQL transactional queue/admission engine
- Supabase Cron for scheduled offer expiration
- Next.js ImageResponse for social cards
- Vitest, Playwright, k6
- GitHub Actions
- Vercel for the frontend and server routes

Start as a modular monolith. Do not introduce additional services without a demonstrated requirement.

## 5. Design system — mandatory

Nextin is a typography-first, editorial, minimalist software product.

**Typography**

- Geist Sans: interface, buttons, tables, navigation, most headings
- Instrument Serif: expressive headline emphasis, editorial moments, share-card typography
- Geist Mono: queue IDs, timestamps, small technical labels

**Colors**

- Primary dark background: `#0D0D0E`
- Primary dark foreground: `#F3F3F1`
- Primary light background: `#FAFAF9`
- Primary light foreground: `#121212`
- Dark border: `#303033`
- Light border: `#E3E3E1`
- Muted text: `#929296` in dark mode
- Semantic success: restrained sage green, only where appropriate

**Layout rules**

- Spacious, precise alignment
- Main marketing content width approximately 1100–1200px
- Large editorial headings
- Hairline borders
- Flat tables and divided rows
- Small button radii
- Limited iconography
- Little or no box shadow
- Responsive, mobile-first visitor experience

**Visual exclusions**

Do not use gradients, glassmorphism, purple/blue SaaS styling, glowing borders, unnecessary illustrations, noisy backgrounds, excessive cards, decorative charts, or overly animated interfaces.

**Screen direction**

- Marketing website: dark-first
- Organizer dashboard: light-first
- Waiting room: monochrome, brandable, extremely focused
- Branded share cards: high-quality typographic layouts

Prioritize visual consistency over component quantity.

## 6. Required application routes

| Route                         | Purpose                                         |
| ----------------------------- | ----------------------------------------------- |
| `/`                           | Marketing website                               |
| `/login`                      | Organizer login                                 |
| `/dashboard`                  | Organizer overview                              |
| `/dashboard/drops/new`        | Create a launch                                 |
| `/dashboard/drops/[id]`       | Launch management and statistics                |
| `/dashboard/drops/[id]/share` | Share-card studio                               |
| `/d/[slug]`                   | Public launch landing page                      |
| `/d/[slug]/status`            | Visitor queue status and claims                 |
| `/api/...`                    | Server-side launch, queue, and claim operations |

The exact API route structure should be documented before implementation.

## 7. Database requirements

Use the following core entities:

**drops:** id, owner_id, slug, title, description, capacity, starts_at, status, next_entry_number, visual_theme, timestamps.

**queue_entries:** id, drop_id, visitor_id, entry_number, status, timestamps.

**admission_offers:** id, drop_id, entry_id, status, expires_at, created_at, claimed_at.

**claims:** id, drop_id, entry_id, offer_id, confirmed_at, reference_code.

Apply appropriate foreign keys, check constraints, uniqueness constraints, and indexes.

All database migrations must be version controlled.

## 8. Queue and reservation invariants

These requirements are non-negotiable.

1. A verified visitor can have at most one queue entry per drop.
2. FIFO entries receive a server-assigned, monotonically increasing position within their drop.
3. Queue order must be defined by committed server-side admission order, not by browser timestamps.
4. An offer can be claimed at most once.
5. An entry can produce at most one confirmed claim.
6. An expired offer cannot become confirmed.
7. The number of active offers plus confirmed claims must never exceed drop capacity.
8. Retrying an operation must not create duplicate entitlements.
9. Organizer and visitor access must be checked server-side.
10. Database failures must not silently leave partially confirmed claims.

Capacity-changing operations must use transactions and appropriate locking. Serialize conflicting operations on the drop record or an equivalent correctness mechanism.

Queue ordering, expiration, and claim transitions must be tested under concurrent execution.

The dashboard must display authoritative data, not invented client-side counters.

## 9. Share-card studio

Implement social cards as a first-class feature.

First release:

- Standard landscape 1200 × 630 PNG
- Dynamic image generation from launch details
- Instrument Serif and Geist typography
- Launch title, brand, capacity, and relevant date
- Minimal monochrome visual treatment
- Public OG metadata so links have previews
- Downloadable card
- Copy public link

The initial design should look like a premium editorial product announcement, not a generic social-media template.

Do not include rapidly changing values such as live queue position in the default OG card.

## 10. Security and authorization

- Supabase Auth for identity
- All sensitive mutations are server-authorized
- Enforce ownership for organizer resources
- Enforce visitor identity for queue status and claim operations
- Never expose secret database credentials or elevated service keys to the browser
- Validate all user input
- Limit upload types and sizes
- Avoid exposing participant email addresses in public APIs
- Store secrets only in environment variables
- Apply appropriate RLS policies to client-accessible Supabase tables
- Never substitute UI visibility checks for backend authorization

## 11. Testing requirements

Use real PostgreSQL integration tests for transactional correctness.

Cover:

- Successful and duplicate queue joining
- Simultaneous joins
- Stable queue order
- Claiming the final available invitation
- Concurrent competing claims
- Expired offers
- Claim retries
- Database transaction rollback
- Unauthorized organizer access
- Unauthorized visitor access
- Dashboard count consistency

Create end-to-end Playwright tests covering launch creation, visiting a public drop, joining, and claiming.

Use k6 for controlled load testing.

Record test workloads, hardware/environment details, actual measurements, and limitations.

Never invent performance numbers.

## 12. GitHub development workflow

Use a GitHub repository named `nextin`.

- Work in short, focused feature branches
- Create meaningful, conventional commits
- Run relevant tests before committing
- Push progress regularly
- Use GitHub Actions for linting, types, tests, and production build
- Merge only reviewed, passing work into main
- Never rewrite shared Git history or force-push without explicit authorization
- Never commit secrets
- Maintain a useful README, architecture documentation, and benchmark reports

## 13. Definition of done

A feature is complete only when:

- It works end to end
- Required backend validation is present
- Relevant tests pass
- Loading, error, and empty states exist
- UI matches Nextin's design system
- Desktop and mobile layouts are checked
- Documentation is updated
- Code is committed and pushed

## 14. MVP release acceptance criteria

Nextin v0.1 is releasable when an organizer can create a published drop, visitors can join and retain their queue position, admission offers are allocated correctly, visitors can claim invitations without overselling, the dashboard shows real statistics, branded cards can be generated and shared, and the application is deployed.

The repository must include reproducible tests and at least one documented performance benchmark.

Prioritize correctness and a complete user journey over adding optional features.
