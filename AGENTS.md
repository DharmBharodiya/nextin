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
- Git commit hash and push status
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

### Development behavior

Before implementing a large task:

1. Break it into small subfeatures.
2. Define an independently testable commit checkpoint for each.
3. Implement one checkpoint.
4. Verify, commit, and push it.
5. Continue to the next checkpoint.

Use the existing agreed feature branch for all checkpoints.
Run the full lint, typecheck, test, and production-build
suite at integration milestones and before task completion.
Distinguish executed checks from checks blocked by missing
configuration; never report unexecuted checks as passing.
Preserve pre-existing uncommitted changes and stage them
only when they belong to the authorized subfeature.

Do not wait for user confirmation between ordinary
commits and pushes on the agreed feature branch.

Never merge into main without user approval.

### Completion report

Report all commit hashes, push results,
tests performed, and unfinished work.
