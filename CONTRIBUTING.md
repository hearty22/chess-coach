# Contributing to Chess Coach

Thanks for taking the time to contribute. Chess Coach is a pnpm monorepo with a React web app, a Fastify API and shared TypeScript packages. The goal is to keep the chess domain deterministic, the package boundaries enforced and the coach bound to evidence.

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Requirements

- Node.js 22 or newer
- pnpm 12 (the version pinned in `package.json`)
- Docker (optional, only to run PostgreSQL locally)

## Setup

```bash
pnpm install
```

To run the whole stack you need PostgreSQL and the API:

```bash
docker compose up -d db
pnpm --filter @hearty22/chess-api db:migrate
pnpm --filter @hearty22/chess-api dev   # API on http://localhost:3001
pnpm dev                                # web on http://localhost:5173
# Or both at once: pnpm dev:all
```

The web dev server proxies `/api` to the API, so no `VITE_API_URL` is needed in development.

Without `COACH_API_KEY` the API runs in BYOK mode: the web app asks for a key and keeps it in memory only. Never commit a key or put one in `.env.example`.

## Before opening a pull request

Run the same pipeline CI runs:

```bash
pnpm check
```

That covers formatting, typecheck, lint, architecture boundaries, engine asset verification, tests and the build. Database and auth tests only run when `DATABASE_URL` is set:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/chesscoach pnpm check
```

## Project layout

- `packages/chess-core` - deterministic domain: PGN, evaluations, report, citations, clock. No DOM or network.
- `packages/contracts` - shared Zod schemas between web and API.
- `packages/engine` - Stockfish UCI adapter, levels and the async queue.
- `apps/web` - React, Vite, Stockfish WASM and IndexedDB.
- `apps/api` - Fastify, Postgres, coach providers, accounts and games.

Dependency boundaries are enforced by dependency-cruiser (`pnpm arch:check`). If you need a new import path, check the allowed layers in `.dependency-cruiser.cjs` first.

## Where to start

- Issues labeled `good first issue`: small, self-contained changes with acceptance criteria.
- Issues labeled `help wanted`: larger features or areas where maintainers want a hand.
- Tests: `apps/web` and `apps/api` have the thinnest coverage.
- Docs: `docs/` (see `docs/README.md` for the index).

Small fixes (typos, docs) do not need an issue first.

## Please discuss first

Open an issue before working on changes that affect:

- The shared contracts (`packages/contracts`) or the report shape (`packages/chess-core/src/report/types.ts`).
- Architecture or package boundaries.
- New runtime dependencies (the web bundle and the API image should stay lean).
- The Stockfish WASM assets or anything GPL-related.
- Big UI changes or a new UI language.

## Commit messages

Conventional prefixes, for example:

```text
feat: import games from Lichess
fix(web): clear reports on logout
docs: translate the API reference
ci: cache the pnpm store
```

## Pull requests

- One focused change per PR.
- Link the issue it closes when there is one.
- Add tests for new behavior and update docs when behavior changes.
- Fill in the PR template checklist.

## Working with AI agents

Agents can pick up issues like any other contributor. To keep their PRs reviewable:

- The issue is the spec: write acceptance criteria before starting.
- Run `pnpm check` and keep the architecture check green.
- Open a draft PR and wait for a maintainer review. Agents do not merge their own work.

See [AGENTS.md](AGENTS.md) for repository-specific agent instructions.
