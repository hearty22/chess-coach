# AGENTS.md

Instructions for AI coding agents working in this repository. Humans: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Project

Chess Coach is a pnpm monorepo (Node >= 22, TypeScript strict). `apps/web` is React 19 + Vite with Stockfish WASM; `apps/api` is Fastify + Postgres; `packages/chess-core` is the deterministic chess domain, `packages/contracts` the shared Zod schemas and `packages/engine` the Stockfish UCI adapter.

## Commands

```bash
pnpm install
pnpm check        # format, typecheck, lint, arch, assets, test, build
pnpm test
pnpm typecheck
pnpm lint
pnpm arch:check
pnpm build
pnpm dev          # web only
pnpm dev:api      # API only
pnpm dev:all      # web + API
```

Database tests need Postgres: `docker compose up -d db` and `DATABASE_URL=postgres://postgres:postgres@localhost:5432/chesscoach`.

## Layout

- `apps/web/src`: `app/`, `features/`, `entities/`, `shared/`. Layers are enforced by dependency-cruiser.
- `apps/api/src`: `modules/<domain>` (routes, service, repository), `http/`, `db/`, `providers/`.
- `packages/chess-core/src`: `game/`, `notation/`, `evaluation/`, `report/`, `coach/`, `clock/`, `model/`, `shared/`.
- `packages/contracts/src`: one file per contract area.
- `packages/engine/src`: UCI parser, analyzer, levels.

## Rules for changes

- Keep `chess-core` deterministic and free of DOM, network and Node-only APIs.
- Cross-package imports go through package barrels. Run `pnpm arch:check` after moving files.
- The coach is evidence-bound: the report is the only source of truth, and every claim must cite plies that exist in it. Do not relax citation validation to make a model answer pass.
- Shared request/response shapes live in `packages/contracts`; change web and API together.
- Do not add runtime dependencies without a prior issue. Do not touch the Stockfish binaries in `apps/web/public/engine`.
- New behavior needs tests. Update `docs/` and `README.md` when behavior changes.
- Do not commit secrets, `.env` files or API keys.

## Style

- TypeScript strict, Prettier (100 columns), conventional commit prefixes (`feat:`, `fix:`, `docs:`, `ci:`, `chore:`).
- One focused change per pull request. Open a draft PR and wait for review; agents do not merge their own work.
