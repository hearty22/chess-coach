<div align="center">

# Chess Coach

**In-browser Stockfish analysis with an AI coach that explains mistakes using evidence from the report.**

[![CI](https://github.com/hearty22/chess-coach/actions/workflows/ci.yml/badge.svg)](https://github.com/hearty22/chess-coach/actions/workflows/ci.yml)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)](https://react.dev/)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)](https://fastify.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)

[Live demo](https://chess-coach-web-dun.vercel.app) · [Case study](https://escalantefacundo-portfolio.vercel.app/en/proyectos/chess-coach) · [Architecture](docs/architecture.md) · [ADRs](docs/decisions.md)

![Chess Coach demo: import a PGN, analyze the game and ask the coach](docs/screenshots/chess-coach-demo.gif)

</div>

## What it does

- **Local Stockfish analysis** in a Web Worker: two passes (depth 12 everywhere, depth 18 on the worst mistakes), a FEN cache in IndexedDB and cancellable progress.
- **Evidence-bound AI coach**: the report is the only source of truth. Responses are structured JSON, every claim cites moves that exist in the report, and an invalid citation triggers one corrective retry.
- **Four providers** (DeepSeek, OpenAI, Anthropic and Google) with configurable reasoning; the API key lives only in memory or on the server in self-host mode.
- **Optional accounts and sync**: argon2id sessions, CSRF protection, GitHub OAuth, games and reports in Postgres/Neon, and offline-first sync with IndexedDB.
- **Progress tracking**: accuracy, ACPL, mistakes by phase, frequent weaknesses and practice recommendations.
- **Play Stockfish**: levels, clocks, pause on tab switch and PGN export.

| Analyze                                                                                                      | Coach                                                                                                     |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| ![Game analysis with board, evaluation, summary and weaknesses](docs/screenshots/chess-coach-analyze.png)    | ![Coach explaining mistakes with citations to report moves](docs/screenshots/chess-coach-coach.png)       |
| **Progress**                                                                                                 | **Play**                                                                                                  |
| ![Progress view with accuracy, ACPL, weaknesses and recent games](docs/screenshots/chess-coach-progress.png) | ![Game against Stockfish with board, clocks and position analysis](docs/screenshots/chess-coach-play.png) |

## Architecture in thirty seconds

```text
packages/chess-core     Deterministic domain with no DOM or network: PGN, evaluations, report, citations, clock.
packages/contracts      Shared Zod schemas between web and API (reports, coach, games, auth).
packages/engine         Stockfish UCI adapter: parser, levels, Worker and async queue.
apps/web                React + Vite + Stockfish WASM + IndexedDB + typed HTTP client.
apps/api                Fastify + Postgres: multi-provider coach, accounts, games and settings.
```

- **Boundaries enforced in CI**: dependency-cruiser validates the `chess-core` module graph, web and API layers, cycles and dead code (`pnpm arch:check`).
- **Contracts on both sides**: the API validates requests with Zod; the web app validates responses before using them.
- **Transactional backend**: OAuth, password changes, sessions, game inserts and reports are atomic or idempotent; one central error handler; typed config validated at boot.
- **232 tests** (114 core, 13 contracts, 32 engine, 28 web, 45 API), deployed on Vercel + Neon, with Docker Compose for self-hosting.

Full detail in [`docs/architecture.md`](docs/architecture.md) and [`docs/decisions.md`](docs/decisions.md).

## Requirements

- Node.js 22+
- pnpm 12
- Docker (optional, for self-hosting)

## Install

```bash
pnpm install
```

## Scripts

| Command              | What it does                     |
| -------------------- | -------------------------------- |
| `pnpm dev`           | Web on `http://localhost:5173`   |
| `pnpm dev:web`       | Web only                         |
| `pnpm dev:api`       | API on `http://localhost:3001`   |
| `pnpm dev:all`       | Web + API together               |
| `pnpm build`         | Build packages and web           |
| `pnpm preview`       | Serve the web build              |
| `pnpm typecheck`     | TypeScript in every package      |
| `pnpm lint`          | ESLint                           |
| `pnpm test`          | Vitest in every package          |
| `pnpm test:coverage` | Coverage report in every package |
| `pnpm arch:check`    | Enforced boundaries and layers   |
| `pnpm check`         | Full pipeline                    |
| `pnpm docker:up`     | Web + API with Docker            |
| `pnpm docker:down`   | Stop containers                  |

## Environment variables

### Web

| Variable       | Default                 | Purpose                                                                                                                                                                                                                      |
| -------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL` | empty (relative `/api`) | Coach API base URL. Leave unset for the same-origin default: Vite proxies `/api` to `localhost:3001` in development, and nginx/Vercel do the same in production. Set it only to point the web app at a different API origin. |

### API

| Variable               | Default             | Purpose                                                 |
| ---------------------- | ------------------- | ------------------------------------------------------- |
| `PORT`                 | `3001`              | HTTP port                                               |
| `DATABASE_URL`         | empty               | Postgres for accounts, games, reports and settings      |
| `WEB_ORIGIN`           | —                   | Comma-separated allowed origins. Required in production |
| `TRUST_PROXY`          | `true` in prod      | `true`, `false` or IPs/CIDR trusted for `X-Forwarded-*` |
| `COACH_PROVIDER`       | `deepseek`          | Provider in `env` mode                                  |
| `COACH_MODEL`          | `deepseek-v4-flash` | Model in `env` mode                                     |
| `COACH_REASONING`      | `medium`            | `low`, `medium` or `high`                               |
| `COACH_API_KEY`        | empty               | When set, the API runs in `env` mode                    |
| `GITHUB_CLIENT_ID`     | empty               | GitHub OAuth (all three required together)              |
| `GITHUB_CLIENT_SECRET` | empty               | GitHub OAuth                                            |
| `GITHUB_CALLBACK_URL`  | empty               | OAuth callback (points to the web proxy)                |

Without `COACH_API_KEY`, the web app asks the user for a key and keeps it in memory only. It is never written to IndexedDB, localStorage or sessionStorage.

## Docker

```bash
cp .env.example .env
pnpm docker:up
```

- Web: http://localhost:8080 (proxies `/api` to the API)
- API: http://localhost:3001/api/health

## Deploy

The web and API are deployed from the monorepo root with local Vercel configs. Link each Vercel project before deploying (the link is stored in `.vercel/project.json`):

```bash
vercel link --yes --project chess-coach-api
vercel deploy --prod --yes --local-config vercel.api.json

vercel link --yes --project chess-coach-web
vercel deploy --prod --yes --local-config vercel.web.json
```

- Web: https://chess-coach-web-dun.vercel.app
- API: https://chess-coach-api-six.vercel.app/api/health

More detail in [`docs/deploy.md`](docs/deploy.md).

## Interface

The app has four tabs:

- **Analyze** (default): library, board, evaluation, move list and coach.
- **Play**: game against Stockfish; starts only with the button and pauses when switching tabs.
- **Progress**: accuracy, ACPL, frequent weaknesses and recent games.
- **Settings**: provider, model, reasoning and ephemeral key.

The design follows an **analysis lab** look: warm paper, faint grid, red annotations and monospaced data. See [`docs/DESIGN.md`](docs/DESIGN.md).

## Documentation

- [`docs/README.md`](docs/README.md) — index.
- [`docs/architecture.md`](docs/architecture.md) — architecture, modules, contracts and enforced boundaries.
- [`docs/decisions.md`](docs/decisions.md) — architecture decision records (ADRs).
- [`docs/usage.md`](docs/usage.md) — usage guide.
- [`docs/api.md`](docs/api.md) — endpoints and contracts.
- [`docs/schema.md`](docs/schema.md) — local and Postgres data schema.
- [`docs/deploy.md`](docs/deploy.md) — Docker and Vercel.
- [`docs/security.md`](docs/security.md) — key handling, sessions and limits.
- [`docs/DESIGN.md`](docs/DESIGN.md) — visual system.
- [`docs/PRODUCT.md`](docs/PRODUCT.md) — product principles.

## Tests

232 tests: 114 in `chess-core`, 13 in `contracts`, 32 in `engine`, 28 in `web` and 45 in `api`. Database and auth tests only run when `DATABASE_URL` is set (always set in CI). `pnpm arch:check` validates boundaries between packages, modules and layers.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and commit conventions. Entry points are labeled `good first issue`; larger ideas are under `help wanted`.

- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md) - report vulnerabilities privately, never in a public issue
- [AGENTS.md](AGENTS.md) - instructions for AI coding agents

## License

GPL-3.0-or-later. `chessops` and `stockfish` are GPL-3.0.
