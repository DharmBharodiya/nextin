# Next.js security patch — November 2026

After the approved November 17 queue pilot finished and its test data was cleaned,
the required local production build exited with `SecurityFatalError` for Next.js
16.4.3. Compilation had completed; that invocation was still a failed build and
was not reported as passing or hidden by retrying past the advisory.

The pinned benchmark builds' runtime audit identified one moderate Next.js package
finding covering two upstream advisories:

- [Root-param disclosure through mixed cache calls](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h).
- [Root-param disclosure through delayed nested cache metadata](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8).

Both document a 16.4.5 patch. Verified that version and its matching ESLint config
exist in the npm registry, then updated only `next` and `eslint-config-next` from
16.4.3 to 16.4.5, with corresponding lockfile changes. No automatic/forced audit
fix, major upgrade, disabled check, Cache Components removal or security bypass
was used. Existing application/data architecture and the design remain intact.

Benchmark integrity: the baseline and optimized measurements remain attributed
to their explicitly approved 16.4.3 source SHAs. This patch happened afterward;
no extra benchmark traffic is permitted by the consumed pilot budget. The measured
59.03% sequential p95 change is not relabeled as a fresh 16.4.5 measurement.
The result report retains the original dependency findings. Future comparison
or sustained-capacity claims on the patched runtime require separately approved
measurement, rather than silently mixing runtime versions.

Local validation passed lint, TypeScript, all 198 unit cases across 21 files,
production build, and all 24 real-provider desktop/mobile browser cases in 50.7
seconds, with zero skips/flaky cases. Scoped browser fixtures were cleaned.
Fresh `npm audit --omit=dev` returned zero findings in every severity category.
The full install audit still reports 22 development-tool findings (10 moderate /
12 high), requiring separate review; no forced breaking upgrade was applied.
Focused commit `8f42a706195b394a823a930cbb9a52e7a4e4e05c` was pushed on
`feat/performance-hardening`; exact required
[CI 44171794035](https://github.com/DharmBharodiya/nextin/actions/runs/44171794035)
passed, independently verified using the authenticated API and latest-attempt
completed `validate` job. Benchmark report changes were preserved separately.

## Follow-up — 2027-01-01

Updated `next` and `eslint-config-next` from 16.4.5 to 16.5.3. Version 16.5.2 fixed
eight advisories (five high, three moderate) that cover 16.4.5; see the
[16.5.2 release notes](https://github.com/vercel/next.js/releases/tag/v16.5.2).
`npm audit` did not report them. The upgrade needed no code changes.

`npm audit fix`, without `--force`, then took the full audit from 18 findings to
six, and production findings are zero. The six are in two development-only chains:

- `drizzle-kit` → `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` → `esbuild`
  (four, moderate)
- `jsdom` → `parse5` (two, high)

npm offers only breaking changes for both, so they were left alone.

Lint, TypeScript, all 198 unit tests and a clean install and production build
passed. PostgreSQL integration, browser and load tests were not run on 16.5.3 at
this point.
