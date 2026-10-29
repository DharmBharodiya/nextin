# Verified résumé metrics — 2026-10-29

Measured application revision: `4bacd2c52b5914b4840fcc03e2d02e30f63e57c0`,
branch `feat/performance-hardening`, Next.js 16.4.3. Required CI passed in
[run 40922075150](https://github.com/DharmBharodiya/nextin/actions/runs/40922075150),
independently verified using the authenticated API and latest-attempt job logs.
Machine-readable evidence: [metrics/2026-10-29.json](metrics/2026-10-29.json).

## Correctness results

| Suite | Passed | Failed | Skipped | Execution |
| --- | ---: | ---: | ---: | --- |
| Unit tests | 178 | 0 | 0 | 20 files; local and required CI |
| PostgreSQL integration | 42 | 0 | 0 | Real disposable PostgreSQL 17 in CI |
| Browser cases | 24 | 0 | 0 | Local real-provider desktop/mobile Chromium; zero flaky cases |
| Combined | **244** | **0** | **0** | Each suite counted once |

The browser suite runs 12 journeys in two device configurations. CI independently
passes 16 browser cases and skips eight that require hosted Supabase credentials;
all 24 ran locally using the authorized confirmed test account. The 244 total does
not add duplicated local/CI executions, and is a test-case count, not code coverage.
Lint, TypeScript and the production build also passed.

### Concurrency evidence

The passing PostgreSQL suite executes these real transactions:

| Workload | Observed asserted result |
| --- | --- |
| 16 competing duplicate joins | One saved queue entry and one consumed number |
| 16 competing admission processors, capacity one | One active offer; no overselling |
| 16 competing identical claims | One durable claim and one stable reference; 15 idempotent retries |
| 12 distinct concurrent visitors after one earlier entry | Unique persisted FIFO numbers covering all 13 entries |

These operations contend through a five-connection pool. The number 16 describes
competing operations, not 16 simultaneous database connections or distinct users.
Expiry/claim races, rollback, ownership, RLS, pause/close and capacity reductions
also pass. Source: [integration tests](../tests/integration/drops.test.mjs), with
executed case names and totals verified in the linked CI job logs.

## Homepage performance — actual lab measurements

Three sequential audits per device; medians shown, without selecting the best run.

| Metric | Mobile | Desktop |
| --- | ---: | ---: |
| Lighthouse Performance | **94** (range 93–94) | **100** (100–100) |
| Accessibility | **100** | **100** |
| Best Practices | **100** | **100** |
| SEO | **100** | **100** |
| First Contentful Paint | 767 ms | 212 ms |
| Largest Contentful Paint | 2,662 ms | 604 ms |
| Total Blocking Time | 201 ms | 16 ms |
| Cumulative Layout Shift | **0** | **0** |

Accessibility, Best Practices, SEO and CLS had the displayed result in all six
audits. Lighthouse returned no runtime errors or run warnings. An automated
accessibility score is not a complete manual accessibility certification.

Environment: Windows 10.0.26300, AMD Ryzen 7 5800H, 16 logical CPUs, Node 22.13.1,
Lighthouse 12.8.2, headless Chromium 156. Production server on localhost:3300;
new browser profiles, default storage reset, no authenticated page or private data.
Mobile: 412 × 823 emulation, simulated 150 ms RTT / 1,638.4 Kbps / 4× CPU slowdown.
Desktop preset: 1,350 × 940, simulated 40 ms RTT / 10,240 Kbps / 1× CPU.
All categories were enabled; no audits or security checks were disabled.

These numbers describe the homepage on a local production build with simulated
throttling. They are not deployed-user field data or API/server capacity. Host
load, browser/tool versions and hosting/network conditions can change the result.
The mobile LCP is reported alongside the desktop result. No before/after performance
improvement percentage or production availability has been measured.

Raw local HTML audits remain in ignored `.benchmarks/`, for example
[mobile run 2](../.benchmarks/lighthouse-mobile-2.report.html) and
[desktop run 2](../.benchmarks/lighthouse-desktop-2.report.html). Sanitized JSON
contains every run's scores/metrics and the configuration, without credentials.

## Security and load-test boundary

The test pass discovered the framework advisory and patched Next.js/its matching
ESLint package from 16.4.0 to 16.4.3. Fresh `npm audit --omit=dev` reports **zero
production dependency findings**. Full `npm audit` still reports **four moderate
development-tool findings** in Drizzle Kit's esbuild dependency chain. No forced
breaking downgrade or security bypass was used. See [Day 5](DAY_5.md) for advisory
links and the patch checkpoint.

The user approved the [isolated API baseline](../benchmarks/APPROVAL.md), but the
benchmark-only Supabase hostname still returns `ENOTFOUND` through system and
public DNS. No benchmark migration, account fixture or timed API load was executed.
Requests/second, API p50/p95/p99, sustained joins/minute and maximum concurrent-user
capacity therefore remain **unmeasured**. The configured workload is a target,
not a résumé result. Restore the benchmark endpoint, verify isolation/TLS again,
then execute the approved workload and retain its database invariant evidence.

## Résumé-ready wording

- Built a transactional PostgreSQL FIFO admission engine with expiring offers and
  idempotent claims; verified zero overselling and duplicate claims in 16-operation
  concurrent retry tests.
- Validated authentication, authorization, queue ordering and recovery with 244
  automated test cases: 178 unit, 42 PostgreSQL integration and 24 desktop/mobile
  browser cases.
- Achieved median Lighthouse Performance scores of 100 desktop and 94 mobile,
  with 100 Accessibility/SEO and zero layout shift across six production-build
  lab audits.

Use the lab qualifier when discussing the performance result. The first two
bullets can be combined to keep a project entry to two strong bullets.

## Reproduction

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and
`npm run test:e2e`. Live browser cases require the ignored confirmed-account
configuration and original verified database CA. SQL concurrency cases use the
required CI workflow's disposable PostgreSQL; do not substitute shared development
data with active Cron.

For Lighthouse, start an owned production server on localhost:3300, set
`CHROME_PATH` to Playwright's installed Chromium executable, and run
`npm exec --yes --package=lighthouse@12.8.2 -- lighthouse http://localhost:3300/`
with `--chrome-flags="--headless --disable-gpu" --quiet --output=json --output=html`
and a unique `--output-path`. Repeat three times with default mobile settings and
three with `--preset=desktop`. Preserve all runs and compute medians; keep the host
otherwise idle. The owned audit server was stopped after measurement.
