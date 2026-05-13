# Contributing to Yadron

Yadron is developed by a solo developer in permanent collaboration with a Kiro AI coding agent. These conventions exist so every contribution — human or agent — produces a predictable diff, minimizes the context needed to review it, and keeps the monolith modular.

## Prerequisites

- Node.js ≥ 20.12
- pnpm ≥ 9.12 (pinned via `packageManager` in `package.json`; install with Corepack: `corepack enable && corepack prepare pnpm@9.12.3 --activate`)
- Docker (for Postgres, Redis, and MinIO during integration tests — arrives in a later phase)

## First-Time Setup

```bash
pnpm install
pnpm dev
```

`pnpm install` installs every workspace package in one pass. `pnpm dev` runs each app's dev task in parallel via Turborepo.

## Branching — Trunk-Based

- `main` is protected and always deployable.
- Work happens on short-lived branches named `feat/<short>`, `fix/<short>`, `refactor/<short>`, `chore/<short>`, etc.
- Merge via pull request only. Even though the team is solo, the PR is the AI-review ritual: Kiro reviews the diff before merge.
- Rebase (or squash-merge) onto `main`. Do not maintain long-lived feature branches.

## Commit Convention — Conventional Commits

Enforced by `commitlint` + Husky (wired in task P0.1.5). Format:

```
<type>(<scope>): <subject>

<body>

<footer>
```

- `type` ∈ `feat | fix | refactor | docs | test | chore | perf | build | ci | style`.
- `scope` is a module or package path: `api/carriers`, `web/quoting`, `ui/button`, `deps`.
- `subject` is imperative, ≤ 72 chars, no trailing period.
- Body explains *why*, not *what*. If the reader has to ask what changed, the diff is too big.
- Footer carries `BREAKING CHANGE: …` and `Closes #…`.

See design §5.9 for examples.

## Code Conventions

Full rules live in [`.kiro/specs/yadron-platform/design.md`](./.kiro/specs/yadron-platform/design.md) §5. The essentials:

- **TypeScript strict** — `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`. No `any`. No non-null assertions (`!`).
- **Named exports only.** Default exports are forbidden outside `.vue` SFCs.
- **Module boundaries.** Cross-module imports go through `modules/<name>/index.ts`. `eslint-plugin-boundaries` fails the build on internal-path imports.
- **No direct `process.env`.** All env reads go through the single `env.ts` file; the `no-direct-env` lint rule enforces this.
- **Money is `{ amount: bigint, currency }`.** Never `number`.
- **Token-only styling.** No raw hex or raw px in component CSS.
- **Every module ships a `README.md` and a `CONTRACT.md`** documenting its public surface and breaking-change history.

## Tests

Write unit tests with the implementation. Integration tests use Testcontainers. Property-based tests (fast-check) cover the 13 correctness properties enumerated in `requirements.md`. E2E smoke tests (Playwright) cover the critical user paths only.

## Kiro Agent Context

Always-active agent conventions live in [`.kiro/steering/`](./.kiro/steering/) (steering files are added during task P0.13). Before opening a PR, confirm the Kiro hooks pass locally — they encode the invariants this document can only describe.

## Security and Secrets

Never commit `.env` files. Use Doppler or 1Password CLI in dev; Fly.io secrets in prod. Report security issues privately to the maintainer rather than through a public issue.
