# Power: Postman / API Client

## Purpose

Make authenticated HTTP requests against the Yadron API (`/api/v1/*`) from inside the IDE. The agent uses this power to smoke-test freshly-built endpoints, reproduce bugs, generate cURL snippets for PRs, and build up confidence before writing E2E tests. It handles the auth dance automatically: login → receive access JWT + `csrf` cookie → attach both on every mutating request.

Under the hood the power uses `curl` (or `fetch` when running in Node). Requests are scoped to `http://localhost:3000` by default; staging URLs are opt-in.

## Keywords

api, http, rest, client, curl, smoke-test, auth, jwt, csrf, login, request, endpoint, openapi, debug

## Inputs

| Input | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `method` | `GET` \| `POST` \| `PUT` \| `PATCH` \| `DELETE` | yes | — | HTTP verb. |
| `path` | string | yes | — | Path on the API, e.g. `/api/v1/shipments`. Absolute URLs also accepted. |
| `body` | JSON object | no | — | Request body. Serialized with `Content-Type: application/json`. |
| `query` | object | no | — | Query-string parameters. Arrays become repeated `key=value` pairs. |
| `headers` | object | no | — | Extra headers. Auth and CSRF headers are added automatically when `auth` is present. |
| `auth` | `{ email, password }` \| `{ token }` \| `none` | no | `none` | Either credentials (triggers `POST /api/v1/auth/login`) or a pre-issued token. |
| `baseUrl` | string | no | `http://localhost:3000` | Override for staging (`https://staging.yadron.dev`) or other environments. |
| `idempotencyKey` | string | no | auto-generated UUID v4 on `POST` | Sent as `Idempotency-Key` header when the endpoint requires it. |
| `timeoutMs` | number | no | `15000` | Abort threshold for the underlying request. |

### Auth flow

1. If `auth = { email, password }`, the power first calls `POST /api/v1/auth/login`, captures:
   - `accessToken` from the JSON body
   - `csrf` cookie value
   - `refreshToken` cookie (kept for the session only, never returned to the caller)
2. Subsequent requests attach:
   - `Authorization: Bearer <accessToken>`
   - `X-CSRF-Token: <csrf>` on every `POST`/`PUT`/`PATCH`/`DELETE`
   - `Cookie: csrf=<value>; yadron_refresh=<value>` so the backend sees both sides of the double-submit.
3. On `401` the power attempts **one** refresh via `POST /api/v1/auth/refresh` before surfacing the error.

Credentials are never written to disk. They live only in the in-memory session for the duration of the power invocation.

## Outputs

```jsonc
{
  "request": {
    "method": "POST",
    "url": "http://localhost:3000/api/v1/shipments/quote",
    "headers": { "Authorization": "Bearer …", "X-CSRF-Token": "…" }
  },
  "response": {
    "status": 200,
    "statusText": "OK",
    "headers": { "content-type": "application/json", "x-trace-id": "…" },
    "body": { "data": { /* … */ } }
  },
  "timing": {
    "totalMs": 142,
    "dnsMs": 0,
    "tlsMs": 0,
    "ttfbMs": 118
  },
  "curl": "curl -X POST http://localhost:3000/api/v1/shipments/quote -H 'Authorization: Bearer …' -H 'X-CSRF-Token: …' -d '{…}'"
}
```

- `body` is parsed as JSON when `content-type` is `application/json`; otherwise returned as a string (truncated to 64 KB).
- Response headers are lowercased.
- The `curl` field is a ready-to-paste command suitable for PR descriptions.

## Example Usage

**Smoke-test `GET /healthz`:**

```
power: postman-or-api-client
input:
  method: GET
  path: /healthz
```

Expected: `200` with `{ status: "ok" }`.

**Create a quote as an authenticated user:**

```
power: postman-or-api-client
input:
  method: POST
  path: /api/v1/shipments/quote
  auth:
    email: dev+ana@yadron.dev
    password: change-me-in-dev
  body:
    from: { postalCode: "44100", countryCode: "MX" }
    to:   { postalCode: "06600", countryCode: "MX" }
    package: { weightKg: 2.5, dimensions: { lengthCm: 30, widthCm: 20, heightCm: 15 } }
```

**Reuse an existing token:**

```
power: postman-or-api-client
input:
  method: GET
  path: /api/v1/me/permissions
  auth:
    token: eyJhbGciOi…
```

## When to Invoke

- To confirm a freshly-built controller responds as expected before writing supertest or Playwright coverage.
- To reproduce a 4xx/5xx reported by the frontend, capturing the exact request/response pair.
- To explore an endpoint's shape while writing the OpenAPI client wrapper (`features/<x>/api.ts`).
- To generate a cURL sample for a PR description or for the module's `README.md`.

Do **not** invoke for:

- Production. The power is wired to dev/staging only.
- Load testing — use a dedicated tool (`k6`, `oha`).
- Anything that mutates real customer data.

## Safety

- Requests to production hostnames are rejected unless the caller sets `baseUrl` explicitly and acknowledges the risk.
- Request/response bodies are truncated in the log at 64 KB to avoid leaking large PII blobs.
- `Authorization` and `Cookie` headers are redacted in persisted logs (kept only in memory during the call).
- The power refuses `POST /api/v1/auth/login` against non-dev hosts with plaintext credentials unless `baseUrl` points to `localhost` or a `*.staging.yadron.dev` host.

## Required Context

- Steering: `security-baseline.md` (CSRF double-submit, cookie flags, auth envelope)
- Skill (when available): `api-error-handling.md`
