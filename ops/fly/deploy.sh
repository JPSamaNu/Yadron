#!/usr/bin/env bash
# Deploy script for Yadron services on Fly.io.
#
# Design refs: §1.13 (Fly.io MVP deploy target)
# Requirements: 23.7 (secure deployment), 28.5 (infrastructure)
#
# Usage:
#   ./ops/fly/deploy.sh [api|worker|all]
#
# Prerequisites:
#   - flyctl installed and authenticated (fly auth login)
#   - Fly.io apps created (fly apps create yadron-api / yadron-worker)
#   - Fly Postgres attached (fly pg create --name yadron-db --region qro)
#   - Secrets set (see ops/fly/README.md for the full catalog)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

check_prerequisites() {
  if ! command -v fly &> /dev/null; then
    log_error "flyctl is not installed. Install from https://fly.io/docs/flyctl/install/"
    exit 1
  fi

  if ! fly auth whoami &> /dev/null; then
    log_error "Not authenticated with Fly.io. Run: fly auth login"
    exit 1
  fi
}

deploy_api() {
  log_info "Deploying yadron-api..."
  fly deploy \
    --config "$SCRIPT_DIR/api.fly.toml" \
    --dockerfile "$ROOT_DIR/ops/docker/Dockerfile" \
    --build-arg TARGET=api \
    --remote-only \
    --strategy rolling \
    "$ROOT_DIR"
  log_info "yadron-api deployed successfully."
}

deploy_worker() {
  log_info "Deploying yadron-worker..."
  fly deploy \
    --config "$SCRIPT_DIR/worker.fly.toml" \
    --dockerfile "$ROOT_DIR/ops/docker/Dockerfile" \
    --build-arg TARGET=worker \
    --remote-only \
    --strategy immediate \
    "$ROOT_DIR"
  log_info "yadron-worker deployed successfully."
}

run_migrations() {
  log_info "Running database migrations on yadron-api..."
  fly ssh console \
    --config "$SCRIPT_DIR/api.fly.toml" \
    --command "npx prisma migrate deploy"
  log_info "Migrations applied."
}

# --- Main ---

check_prerequisites

TARGET="${1:-all}"

case "$TARGET" in
  api)
    deploy_api
    ;;
  worker)
    deploy_worker
    ;;
  migrate)
    run_migrations
    ;;
  all)
    log_info "Deploying all Yadron services..."
    run_migrations
    deploy_api
    deploy_worker
    log_info "All services deployed."
    ;;
  *)
    log_error "Unknown target: $TARGET"
    echo "Usage: $0 [api|worker|migrate|all]"
    exit 1
    ;;
esac
