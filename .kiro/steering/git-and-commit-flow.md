# Git & Commit Flow

Git conventions, branching strategy, and commit standards for the Yadron platform.

## Conventional Commits

All commits must follow the [Conventional Commits](https://www.conventionalcommits.org/) specification. Enforced by `commitlint` via a `husky` `commit-msg` hook.

### Commit Types

| Type | When to use |
|---|---|
| `feat` | A new feature or user-facing capability |
| `fix` | A bug fix |
| `chore` | Maintenance (deps, config, CI, tooling) |
| `docs` | Documentation only |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `test` | Adding or updating tests |
| `perf` | Performance improvement |
| `ci` | CI/CD pipeline changes |
| `style` | Formatting, whitespace (no logic change) |

### Format

```
<type>(<scope>): <short description>

[optional body]

[optional footer(s)]
```

### Scope Examples

- `feat(auth): add refresh token rotation`
- `fix(money): handle zero-amount edge case in subtraction`
- `chore(deps): update prisma to 5.15`
- `docs(steering): add i18n-and-money guide`
- `refactor(carriers): extract adapter base class`
- `test(permissions): add PBT for resolver determinism`

### Rules

- Subject line: imperative mood, lowercase, no period, max 72 characters
- Body: wrap at 100 characters, explain *what* and *why* (not *how*)
- Breaking changes: add `BREAKING CHANGE:` footer or `!` after type/scope
- Reference issues: `Closes #123` or `Refs #456` in footer

## Branching Strategy

### Branch Naming

| Pattern | Purpose |
|---|---|
| `feature/<short-description>` | New features |
| `fix/<short-description>` | Bug fixes |
| `chore/<short-description>` | Maintenance, tooling, deps |
| `docs/<short-description>` | Documentation updates |
| `refactor/<short-description>` | Code restructuring |

Examples:
- `feature/refresh-token-rotation`
- `fix/money-negative-balance`
- `chore/upgrade-vitest-2`

### Rules

- `main` is the production branch — always deployable
- **Never force push to `main`**
- All changes reach `main` via pull request
- Branch from `main`, merge back to `main`
- Delete branches after merge

## Pull Requests

### Merge Strategy

- **Squash merge** preferred — keeps `main` history linear and clean
- Each squash commit message follows Conventional Commits format
- Rebase merge acceptable for multi-commit PRs where history matters

### PR Template

```markdown
## Summary
<!-- What does this PR do? One paragraph. -->

## Changes
<!-- Bullet list of notable changes -->

## Testing
<!-- How was this tested? What commands to run? -->

## Checklist
- [ ] Tests pass (`pnpm test`)
- [ ] Lint passes (`pnpm lint`)
- [ ] No N+1 queries introduced (checked with `prefer-prisma-include`)
- [ ] Audit log entries added for security-sensitive actions
- [ ] No `process.env` usage outside ConfigService
- [ ] No cross-module internal imports
```

### PR Size Guidelines

- Aim for < 400 lines changed per PR
- Large features: split into stacked PRs (base → layer 1 → layer 2)
- Each PR should be independently reviewable and deployable

## Husky Hooks

| Hook | Action |
|---|---|
| `commit-msg` | Run `commitlint` — reject non-conforming messages |
| `pre-commit` | Run `lint-staged` (ESLint + Prettier on staged files) |

## CI Checks (required to merge)

- `pnpm lint` — ESLint passes
- `pnpm test` — all unit tests pass
- `pnpm build` — TypeScript compiles without errors
- `pnpm audit` — no high/critical vulnerabilities
- Commit message format validated by commitlint in CI

## Tags & Releases

- Semantic versioning: `vMAJOR.MINOR.PATCH`
- Tags created on `main` after significant milestones
- Changelog generated from Conventional Commits (future: `standard-version` or `changesets`)
