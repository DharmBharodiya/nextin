# Nextin — Codex Working Rules

Read docs/MASTER_SPEC.md before implementing features.

## Priorities

1. Correct backend behavior
2. Maintain the approved design system
3. Complete working user journeys
4. Tests and documentation
5. Performance optimization after measurement

## Architecture

- Next.js App Router and TypeScript
- Supabase Auth and PostgreSQL
- Drizzle migrations
- Server-side authorization
- Transactional admission and claim operations
- No extra services unless justified

## Design

- Geist Sans, Instrument Serif, Geist Mono
- Dark marketing, light dashboard
- Minimal monochrome aesthetic
- Spacious editorial layouts
- Thin dividers and restrained motion
- No gradients, glassmorphism, purple SaaS
  styling, generic dashboards, or decorative UI

## Development process

- Implement one focused feature at a time
- Explain the plan before substantial edits
- Use branches named feat/_, fix/_, or chore/\*
- Do not silently change the architecture
- Preserve existing working functionality
- Add relevant automated tests
- Run lint, typecheck, tests, and build
- Review git diff before committing
- Use conventional commit messages
- Push passing changes to the feature branch
- Verify the pushed commit's required CI jobs before continuing
- Request review before merging to main
- Never commit secrets or .env.local

## Backend correctness

- No duplicate queue entries per verified visitor
- No duplicate confirmed claims
- No expired claims
- Never exceed drop capacity
- Make retries idempotent
- Test conflicting database transactions
- Check authorization on every sensitive route

## Completion report

After each task, report:

- Files changed
- Feature completed
- Tests run and results
- Branch, full commit SHA, push status, and GitHub Actions run URL
- Verified CI result and verification method
- Known limitations
- Recommended next task

## Git & GitHub Workflow — Mandatory

We follow an incremental development workflow.

### Commit frequency

- Never wait until an entire phase or day's work is
  completed before committing.
- Make a commit after each small, meaningful,
  independently understandable subfeature.
- Prefer multiple focused commits over one large
  commit containing unrelated changes.
- Examples of commit boundaries:
  - Adding a database schema
  - Implementing an authentication callback
  - Building a working form
  - Adding form validation
  - Implementing one API endpoint
  - Creating a reusable UI component
  - Adding tests for an existing feature
  - Fixing a specific bug

### Push frequency

- Push each passing commit to the current GitHub
  feature branch whenever remote access is available.
- Never wait until the end of a day to push.
- If pushing fails, report the error and retain
  the local commit.
- Do not force-push or rewrite shared history.
- Never push directly to main for feature work.

### Before each commit

1. Review `git diff` and `git status`.
2. Stage only files relevant to the subfeature.
3. Run the relevant tests and checks.
4. Confirm no credentials or secrets are staged.
5. Create a conventional commit.
6. Push to the current feature branch.
7. Verify CI for the exact pushed SHA using the mandatory gate below.

### Development behavior

Before implementing a large task:

1. Break it into small subfeatures.
2. Define an independently testable commit checkpoint for each.
3. Implement one checkpoint.
4. Run local checks, review, commit, and push it.
5. Wait for verified passing CI before the next checkpoint.

Use the existing agreed feature branch for all checkpoints.
Run the full lint, typecheck, test, and production-build
suite at integration milestones and before task completion.
Distinguish executed checks from checks blocked by missing
configuration; never report unexecuted checks as passing.
Preserve pre-existing uncommitted changes and stage them
only when they belong to the authorized subfeature.

Do not wait for user confirmation between ordinary
commits and pushes on the agreed feature branch.
Always wait for CI; the explicit confirmation fallback
below applies when CI status cannot be retrieved.

Never merge into main without user approval.

### Completion report

Report each checkpoint's branch, full commit SHA,
push result, GitHub Actions run URL, verified CI result,
tests performed, and unfinished work.

## Mandatory GitHub Actions CI Gate

CI verification is required throughout development.

### Before starting a new development phase

1. Fetch current remote refs without overwriting local work.
2. Verify the previous phase is merged into main and check
   CI for its latest feature commit's exact SHA.
3. Verify CI for the latest remote main commit's exact SHA.
4. Verify the current feature branch is based on
   the latest main.
5. Do not begin new feature work if CI is failing,
   pending, cancelled, or cannot be verified.

These checks do not authorize merging into main.
For Day 3, both the latest Day 2 commit and latest main
must pass this gate before implementing queue features.

### After every meaningful subfeature

1. Run relevant local checks.
2. Review and commit the completed subfeature.
3. Push the commit to the feature branch.
4. Identify the exact pushed commit SHA.
5. Find every applicable required workflow run for that
   exact SHA and branch. Do not substitute an older run
   or another commit's successful check.
6. Wait until all required workflows and jobs finish.
7. Inspect the latest run attempt and confirm every
   required job completed successfully.
8. Report the verified result before implementing the
   next subfeature or declaring the checkpoint complete.

A missing run may still be waiting to start. Pending,
failed, cancelled, timed-out, or skipped required jobs
do not satisfy the gate. Do not push the next subfeature
while verification of the current checkpoint is pending.

### How to inspect the exact run

Prefer GitHub CLI when installed and authenticated:

1. Check authentication with `gh auth status`.
2. Discover runs using `gh run list --branch <branch>
   --commit <full-sha> --workflow ci.yml --event push`.
   Inspect any other required workflows as well.
3. Confirm the run's SHA and branch with `gh run view
   <run-id> --json headSha,headBranch,status,conclusion,url,jobs`.
4. Wait using `gh run watch <run-id> --exit-status`, then
   inspect the final jobs and conclusion with `gh run view`.
5. Retrieve failures using `gh run view <run-id> --log-failed`.

An authenticated GitHub API may be used if CLI access is
unavailable. Match `head_sha`, branch, and triggering event,
inspect jobs from the latest `run_attempt`, and retain the
run's `html_url` for the checkpoint report. Never print
authentication tokens or credentials.

The current required workflow is `.github/workflows/ci.yml`
and its required job is `validate`. Re-inspect the workflow
configuration if required workflows or jobs change.

### If CI fails

1. STOP implementing new features.
2. Retrieve the failed GitHub Actions logs.
3. Identify the exact failing job and root cause.
4. Reproduce the issue locally where possible.
5. Fix the underlying issue without weakening
   security, tests, or TypeScript checks.
6. Run relevant local checks, review, commit, and push a
   focused fix while preserving unrelated work.
7. Apply the same exact-SHA gate to the corrective commit.
8. Only then resume feature development.

Do not solve CI failures by skipping tests,
disabling checks, or hiding errors.

### If GitHub Actions cannot be checked

If neither authenticated CLI nor API access can retrieve
CI status, or the exact run cannot be identified:

1. Stop at the current safe checkpoint.
2. Give the user the branch, exact pushed SHA, and run
   URL if available. Explicitly ask whether that latest
   GitHub Actions run passed or they received a failure
   notification.
3. Request relevant failed logs if it failed.
4. Wait for explicit confirmation before proceeding.
   Silence or elapsed time is not confirmation.
5. Record user confirmation as the verification method;
   do not claim the result was independently retrieved.

Never assume CI succeeded simply because the
git push command succeeded.

### CI verification report

After each checkpoint report:

- Branch name
- Full commit SHA and push result
- GitHub Actions run URL
- CI status: passed, failed, pending, or unverified
- Verification method: CLI, authenticated API, or user confirmation
- Failed jobs, if any
- Next planned task

### Frequent commits are still mandatory

Continue making small, meaningful commits and
pushing after every completed subfeature.

Do not accumulate an entire phase into one commit.
Do not merge into main without user approval.
