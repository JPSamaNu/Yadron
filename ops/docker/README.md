# ops/docker

Dockerfiles and Compose stacks for local development and container image builds.

## Dockerfiles

### API (`api.Dockerfile`)

Multi-stage build for the NestJS backend:

- **Stage 1 (builder)**: `node:20-alpine`, installs pnpm via corepack, copies workspace files, installs deps, generates Prisma client, builds to `dist/`, prunes to production deps.
- **Stage 2 (runner)**: `node:20-alpine`, copies only `dist/` + production `node_modules` + `prisma/` schema. Runs as non-root user. Exposes port 3000.

```bash
# Build from repo root
docker build -f ops/docker/api.Dockerfile -t yadron-api .

# Or using the app-local Dockerfile
docker build -f apps/api/Dockerfile -t yadron-api .
```

### Web (`web.Dockerfile`)

Multi-stage build for the Vue 3 + Vite SPA:

- **Stage 1 (builder)**: `node:20-alpine`, installs pnpm via corepack, copies workspace files, installs deps, builds static assets to `dist/`.
- **Stage 2 (runner)**: `nginx:alpine`, serves the built SPA with custom nginx config for client-side routing (SPA fallback to `index.html`).

```bash
# Build from repo root
docker build -f ops/docker/web.Dockerfile -t yadron-web .

# Or using the app-local Dockerfile
docker build -f apps/web/Dockerfile -t yadron-web .
```

## Docker Compose

### Development stack (`docker-compose.dev.yml`)

Infrastructure-only for local development (postgres + redis). Use with `pnpm dev` for the app processes:

```bash
docker compose -f ops/docker/docker-compose.dev.yml up -d
pnpm dev
```

### Full stack (`docker-compose.yml` at repo root)

All services containerized (postgres, redis, api, web):

```bash
docker compose up -d          # Start everything
docker compose up -d postgres redis  # Infrastructure only
docker compose logs -f api    # Follow API logs
docker compose down           # Stop all
```

## .dockerignore

The `.dockerignore` file excludes `node_modules`, `dist`, `.env`, `.git`, and other non-essential files from the Docker build context to keep image builds fast and small.

## Design References

- §1.3 — NestJS 10 + Fastify
- §1.1 — Vue 3 + Vite
- §1.13 — Deployment targets (Fly.io → AWS Fargate)
- §4.1 — Repository layout
