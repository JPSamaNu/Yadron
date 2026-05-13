# ─────────────────────────────────────────────────────────────────────────────
# Yadron Web — Multi-stage Dockerfile
# Design refs: §1.1 (Vue 3 + Vite), §1.13 (containerized deploy)
# Base: node:20-alpine (build) → nginx:alpine (serve)
#
# Build from repo root:
#   docker build -f ops/docker/web.Dockerfile -t yadron-web .
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: builder ─────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

# Enable corepack for pnpm
RUN corepack enable && corepack prepare pnpm@9.12.3 --activate

WORKDIR /app

# Copy workspace root files needed for install
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml turbo.json ./

# Copy package.json files for all workspace packages (for dependency resolution)
COPY apps/web/package.json apps/web/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/ui/package.json packages/ui/

# Install all dependencies (including devDependencies for build)
RUN pnpm install --frozen-lockfile

# Copy source code for the web app and its workspace dependencies
COPY packages/config/ packages/config/
COPY packages/contracts/ packages/contracts/
COPY packages/ui/ packages/ui/
COPY apps/web/ apps/web/

# Build the web app (outputs to apps/web/dist/)
RUN pnpm --filter @yadron/web build

# ── Stage 2: runner (nginx) ──────────────────────────────────────────────────
FROM nginx:alpine AS runner

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom nginx config for SPA routing
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

# Copy built static files
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
