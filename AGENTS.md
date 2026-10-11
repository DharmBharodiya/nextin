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
