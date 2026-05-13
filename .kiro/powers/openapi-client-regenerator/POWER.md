# Power: OpenAPI Client Regenerator

## Purpose

Regenerate the TypeScript client that the frontend uses to talk to the Yadron API. The power fetches `GET /api/v1/openapi.json` from a running API instance, pipes it into `openapi-typescript-codegen`, and writes the output into `packages/contracts/src/client/`. It reports which files changed and how many operations the new schema exposes, so the agent can tell at a glance whether a backend change is breaking.

This power replaces the manual sequence of "start the API, curl the schema into a file, run pnpm generate, diff the output". It is the canonical way to refresh the frontend types after any backend controller change.

## Keywords

openapi, codegen, contracts, typescript, client, swagger, frontend, sdk, regenerate, sync, types

## Inputs

| Input | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `apiBaseUrl` | string | no | `http://localhost:3000` | Base URL of the running API. The power fetches `${apiBaseUrl}/api/v1/openapi.json`. |
| `outputDir` | string | no | `packages/contracts/src/client` | Target directory for generated files. Must live under `packages/contracts/src/`. |
| `schemaSnapshotPath` | string | no | `packages/contracts/openapi.snapshot.json` | Where to save the raw schema. Committed so diffs are reviewable. |
| `generator` | `openapi-typescript-codegen` \| `openapi-typescript` | no | `openapi-typescript-codegen` | Which codegen tool to invoke. The default matches the pnpm script. |
| `dryRun` | boolean | no | `false` | If `true`, report the changes that would be made without writing files. |
| `failOnBreakingChanges` | boolean | no | `false` | When `true`, exit with a non-zero status if operations are removed or renamed vs the previous snapshot. |

### Underlying command

```bash
pnpm -C packages/contracts generate
```

The power ensures the API is reachable before running the script. If the API is down it returns a structured error instead of running codegen against a stale snapshot.

## Outputs

```jsonc
{
  "api": {
    "baseUrl": "http://localhost:3000",
    "openapiVersion": "3.1.0",
    "title": "Yadron API",
    "version": "0.1.0"
  },
  "stats": {
    "operations": 84,
    "schemas": 137,
    "paths": 42
  },
  "diff": {
    "operationsAdded":   ["POST /api/v1/shipments/cancel"],
    "operationsRemoved": [],
    "operationsChanged": ["POST /api/v1/shipments/quote (response.data.options.0.currency added)"]
  },
  "files": {
    "written":   ["packages/contracts/src/client/services/ShipmentsService.ts", "…"],
    "unchanged": 112,
    "removed":   []
  },
  "snapshotPath": "packages/contracts/openapi.snapshot.json",
  "durationMs": 2140
}
```

- `operationsChanged` entries use JSON-pointer-style paths so reviewers can find the exact field.
- `files.written` is a relative path list from the repo root, ready for a `git add`.
- When `dryRun: true`, `files.written` lists what would be written but nothing is touched on disk.

## Example Usage

**Standard refresh against the dev API:**

```
power: openapi-client-regenerator
input: {}
```

**Refresh against staging, fail on breaking changes (CI usage):**

```
power: openapi-client-regenerator
input:
  apiBaseUrl: https://staging.yadron.dev
  failOnBreakingChanges: true
```

**Preview only, no writes:**

```
power: openapi-client-regenerator
input:
  dryRun: true
```

## When to Invoke

- Immediately after adding or editing a controller under `apps/api/src/modules/**/controllers/`.
- After changing a response DTO or request DTO that is exposed through a controller.
- When the frontend reports "type `XService.quote` does not exist" — the types are stale, regenerate.
- Before opening a PR that touches backend endpoints, so the generated client is part of the same diff.
- After pulling a branch that includes backend changes — regenerate to unblock frontend TypeScript.

Do **not** invoke when:

- The API is not running — the power will fail with `API_UNREACHABLE`.
- You are on `main` with no backend changes — the output will be a no-op and pollutes PRs.

## Safety

- `outputDir` is validated to live inside `packages/contracts/src/`; paths outside that tree are rejected.
- The power writes files atomically (temp file → rename) so a failed run never leaves partial output.
- The raw schema snapshot is committed so every regeneration is reviewable as a diff.
- Network access is limited to the configured `apiBaseUrl`; no third-party codegen service is contacted.
- When `failOnBreakingChanges: true`, removed or renamed operations exit non-zero with a structured report — safe for CI gating.

## Required Context

- Steering: `frontend-conventions.md` (OpenAPI codegen usage section)
- Steering: `nestjs-standards.md` (OpenAPI decorators section)
