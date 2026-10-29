# Verified résumé metrics — 2026-10-29

Branch: `feat/performance-hardening`, Next.js 16.4.3. Latest validation revision:
`31b4f48f96d9c8ca53fe82f8a31eb2246f65a4bf`, required
[CI 40961236542](https://github.com/DharmBharodiya/nextin/actions/runs/40961236542),
independently verified through the authenticated API and latest-attempt `validate`
job. Lighthouse measured `4bacd2c52b5914b4840fcc03e2d02e30f63e57c0`; API benchmarks
measured the separately pinned `3e272b1e56110fc28b6440f9025f6ad9c18fc3c5` production
build. Later changes concern benchmark tooling/tests/documentation, not engine
optimization. Evidence: [test/Lighthouse JSON](metrics/2026-10-29.json),
[API JSON](metrics/2026-10-29-api.json), [full API report](API_BENCHMARKS.md).

## Correctness results

| Suite | Passed | Failed | Skipped | Execution |
| --- | ---: | ---: | ---: | --- |
| Unit tests | 184 | 0 | 0 | 20 files; local and required CI |
| PostgreSQL integration | 42 | 0 | 0 | Real disposable PostgreSQL 17 in CI |
| Browser cases | 24 | 0 | 0 | Local real-provider desktop/mobile Chromium; zero flaky cases |
| Combined | **250** | **0** | **0** | Each suite counted once |

The browser suite runs 12 journeys in two device configurations. CI independently
passes 16 browser cases and skips eight that require hosted Supabase credentials;
all 24 ran locally using the authorized confirmed test account. The 250 total does
not add duplicated local/CI executions, and is a test-case count, not code coverage.
Lint, TypeScript and the production build also passed.
The original 244-case report preceded six additional benchmark regression cases.
The final browser rerun passed all 24 in 46.9 seconds after fixing response
synchronization; an earlier run's one mobile timeout remains documented in Day 5.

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

The approved isolated API baseline ran against real confirmed sessions and a
separate Supabase database. All six profiles were attempted. The full report
preserves failed runs and export failures; this was not an entirely passing load
suite. These are local-app/hosted-test-database measurements, not production SLOs.

| Verified workload | Actual result |
| --- | --- |
| Admission, 10 organizer VUs, two fresh launches | 1,000 offers each in 7.630 / 7.124 seconds; **131.06–140.38 offers/s**, zero overselling |
| Claim retries, 20 VUs, one offer | **100 requests**, one durable claim, **99 identical retries**, zero errors; **p95 760.38 ms**, p99 809.89 ms |
| Sequential joins, two fresh launches | 100 new memberships each, zero errors; p95 **502.17 / 549.51 ms** |
| Queue polling, 100 VUs | First run: **600 requests**, zero errors; p95 2,341.54 ms. Second: 600 error-free raw measurements, summary export failed |

The claim test measured 62.51 requests/s over a **1.600-second burst**. It does
not establish sustained endpoint capacity. Admission throughput divides persisted
new offers by the entire measured scenario duration, including its 100 publish
requests. Results from different endpoints must not be combined as one throughput.

**Failed targets:** 1,000 fresh joins/minute stopped after 11.198 seconds with
timeouts/dropped iterations. The 100-visitor simultaneous-join burst returned 100
timeouts. Neither is a supported-capacity résumé claim. After outstanding SQL
drained, both launches retained unique FIFO entries and respected capacity.
Join lock contention requires optimization and a newly approved controlled
comparison; no improvement percentage has been measured.

## Résumé-ready wording

- Built a transactional PostgreSQL FIFO admission engine with expiring offers and
  idempotent claims; verified zero overselling and duplicate claims in 16-operation
  concurrent retry tests.
- Validated authentication, authorization, queue ordering and recovery with 250
  automated test cases: 184 unit, 42 PostgreSQL integration and 24 desktop/mobile
  browser cases.
- Benchmarked transactional admission against isolated PostgreSQL, allocating
  1,000 offers in under eight seconds across two runs with zero overselling;
  verified 100 claim requests across 20 virtual users produced one durable claim
  and 99 identical retries, with 760 ms p95 latency.
- Achieved median Lighthouse Performance scores of 100 desktop and 94 mobile,
  with 100 Accessibility/SEO and zero layout shift across six production-build
  lab audits.

Use the lab qualifier when discussing the performance result. Choose two or three
bullets for your résumé; keep the detailed workload limits available for interviews.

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
