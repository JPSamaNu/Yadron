# Yadron

Multi-carrier shipping platform for Mexico, architected for international scale. Yadron unifies quoting, label purchase, tracking, prepaid and credit billing, and flexible CFDI invoicing behind a single account hierarchy with a permission-based access model. It is built by a solo developer in permanent collaboration with a Kiro AI coding agent, so every architectural decision optimizes for both human navigability at scale and minimum agent context per feature.

## Spec

This repository is a spec-driven project. The authoritative contract lives in `.kiro/specs/yadron-platform/`:

- [`requirements.md`](./.kiro/specs/yadron-platform/requirements.md) — 40 EARS-formatted requirements.
- [`design.md`](./.kiro/specs/yadron-platform/design.md) — architectural contract (decisions, data, modules, folders, conventions, design system, phased roadmap, Kiro agent context architecture).
- [`tasks.md`](./.kiro/specs/yadron-platform/tasks.md) — phased, checkbox-driven implementation plan.

When this README and the spec disagree, the spec wins.

## Repository Layout

This is a pnpm + Turborepo monorepo. The tree follows design §4.1:

```
yadron/
├── apps/
│   ├── api/        # NestJS backend
│   └── web/        # Vue 3 SPA
├── packages/
│   ├── contracts/  # OpenAPI types + shared domain TS types
│   ├── ui/         # Design system (components + tokens)
│   ├── config/     # ESLint, tsconfig bases, Prettier
│   └── testing/    # Shared test helpers, fast-check generators
├── ops/
│   ├── docker/
│   ├── fly/
│   └── migrations/
└── .kiro/          # Specs, steering, skills, hooks
```

## Getting Started

Requirements: Node.js ≥ 20.12 and pnpm ≥ 9.12. If pnpm is not installed, enable it via Corepack:

```bash
corepack enable
corepack prepare pnpm@9.12.3 --activate
```

Then:

```bash
pnpm install
pnpm dev        # run every app in parallel (once apps land)
pnpm build      # build everything through Turborepo
pnpm test       # run unit, integration, and property tests
pnpm lint       # ESLint + Prettier check
pnpm typecheck  # strict TypeScript check
```

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for branching strategy, commit convention, and the Kiro-driven workflow.
