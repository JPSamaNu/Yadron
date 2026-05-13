# ─────────────────────────────────────────────────────────────────────────────
# Yadron API — Multi-stage Dockerfile
# Design refs: §1.3 (NestJS 10), §1.13 (containerized deploy)
# Base: node:20-alpine | Builds to dist/ via `nest build`
#
# Build from repo root:
#   docker build -f ops/docker/api.Dockerfile -t yadron-api .
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: builder ─────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

# Enable corepack for pnpm
RUN corepack enable && corepack prepare pnpm@9.12.3 --activate

WORKDIR /app

# Copy workspace root files needed for install
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml turbo.json ./

# Copy package.json files for all workspace packages (for dependency resolution)
COPY apps/api/package.json apps/api/
COPY apps/api/prisma/ apps/api/prisma/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/testing/package.json packages/testing/
COPY packages/ui/package.json packages/ui/

# Install all dependencies (including devDependencies for build)
RUN pnpm install --frozen-lockfile

# Copy source code for the API and its workspace dependencies
COPY packages/config/ packages/config/
COPY packages/contracts/ packages/contracts/
COPY apps/api/ apps/api/

# Generate Prisma client
RUN pnpm --filter @yadron/api prisma:generate

# Build the API
RUN pnpm --filter @yadron/api build

# Prune to production dependencies only
RUN pnpm --filter @yadron/api deploy --prod /app/pruned

# Copy Prisma client into pruned output (needed at runtime)
RUN cp -r /app/apps/api/node_modules/.prisma /app/pruned/node_modules/.prisma 2>/dev/null || true
RUN cp -r /app/apps/api/node_modules/@prisma /app/pruned/node_modules/@prisma 2>/dev/null || true

# ── Stage 2: runner ──────────────────────────────────────────────────────────
FROM node:20-alpine AS runner

# Security: run as non-root
RUN addgroup -g 1001 -S yadron && \
    adduser -S yadron -u 1001 -G yadron

WORKDIR /app

# Copy built artifacts and production node_modules
COPY --from=builder --chown=yadron:yadron /app/apps/api/dist ./dist
COPY --from=builder --chown=yadron:yadron /app/pruned/node_modules ./node_modules
COPY --from=builder --chown=yadron:yadron /app/apps/api/prisma ./prisma

USER yadron

EXPOSE 3000

ENV NODE_ENV=production

CMD ["node", "dist/main.js"]
