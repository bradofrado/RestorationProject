# Witnesses of the Restoration

A timeline and essays on Latter-day Saint history, each backed by links to its sources.
Next.js 15 (App Router), React 18, tRPC, Prisma on Postgres, Tailwind 3.

## Rules

- Every write to events, topics and essays goes through `src/server/services`. Never write to them from a router, tool or page.
- Services check permissions themselves and record changes with `recordChange`. Essay autosave is the only write that is not recorded.
- Dates are `YYYY-MM-DD`, `YYYY-MM` or `YYYY` strings outside the database. Convert only in `src/utils/event-date.ts`, in UTC.
- Migrations only add. Undoing a release must never need a database step.
- Delete by setting `isDeleted`. Never remove rows.
- Never log passwords, tokens, emails or whole documents.
- Accept only http and https links. Never render stored text as HTML.
- Essays are BlockNote documents, described in `docs/essay-editor`. Public pages must not load BlockNote.
- Never use the native `<select>`. Use `SelectDropdown` or `Dropdown` from `src/utils/components/base`.
- Use `zod` in the app and `zod4` only in `src/server/mcp`, which holds the tools that Claude uses at `/mcp`.

## Commands

- `pnpm compose`: local Postgres with sample data
- `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
- `pnpm test:integration`: requests to the API against a separate test database (`tests/integration/README.md`)

## Trying it signed in

The Clerk keys in `.env` are for a development instance. You may add users to it, such as the sample accounts under "Signing in" in `README.md`. Do not make a temporary Clerk instance. Never add users to a production instance (`sk_live_`).

## Before you finish

Run lint, typecheck and both test commands. Any new or changed procedure, route or tool needs integration tests: what should happen, who is refused, and that a refusal writes nothing.

Put every screenshot you take to check a change in its pull request as evidence, with `gh pr create --attach '<file>#<alt text>'` or `gh pr edit --attach`. Do not commit the images. The repository is public, so only show made-up data, never real emails or unpublished drafts.
