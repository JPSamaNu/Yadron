#!/usr/bin/env bash
# sync-secrets.sh — Pull secrets from Doppler and import them into Fly.io
#
# Usage:
#   ./ops/fly/sync-secrets.sh <app> [doppler-config]
#
# Arguments:
#   app             Fly app name (e.g. yadron-api, yadron-worker,
#                   yadron-api-staging, yadron-worker-staging)
#   doppler-config  Doppler config to pull from (e.g. prd_api, stg_api).
#                   If omitted, inferred from the app name.
#
# Prerequisites:
#   - doppler CLI authenticated (`doppler login`)
#   - fly CLI authenticated (`fly auth login`)
#   - Doppler project set to "yadron" (`doppler setup` or DOPPLER_PROJECT env)
#
# Design refs: §1.20 (secrets management)
# Requirements: 23.6, 23.7, 23.8
#
# This script:
#   1. Downloads all secrets from the specified Doppler config as env format
#   2. Pipes them directly to `fly secrets import` for the target app
#   3. Never writes secrets to disk (no intermediate .env file)
#
# Security: secrets flow through a pipe and are never persisted to the
# filesystem. The Doppler CLI authenticates via its service token or
# user session; the Fly CLI uses its stored credentials.

set -euo pipefail

# --- Color helpers ---
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

info()  { echo -e "${GREEN}[info]${NC}  $*"; }
warn()  { echo -e "${YELLOW}[warn]${NC}  $*"; }
error() { echo -e "${RED}[error]${NC} $*" >&2; }

# --- Argument parsing ---
APP="${1:-}"
DOPPLER_CONFIG="${2:-}"

if [[ -z "$APP" ]]; then
  error "Usage: $0 <fly-app-name> [doppler-config]"
  error ""
  error "Examples:"
  error "  $0 yadron-api prd_api"
  error "  $0 yadron-worker prd_worker"
  error "  $0 yadron-api-staging stg_api"
  error "  $0 yadron-worker-staging stg_worker"
  exit 1
fi

# --- Infer Doppler config from app name if not provided ---
if [[ -z "$DOPPLER_CONFIG" ]]; then
  case "$APP" in
    yadron-api)
      DOPPLER_CONFIG="prd_api"
      ;;
    yadron-worker)
      DOPPLER_CONFIG="prd_worker"
      ;;
    yadron-api-staging)
      DOPPLER_CONFIG="stg_api"
      ;;
    yadron-worker-staging)
      DOPPLER_CONFIG="stg_worker"
      ;;
    *)
      error "Cannot infer Doppler config for app '$APP'."
      error "Please provide the config explicitly as the second argument."
      exit 1
      ;;
  esac
  info "Inferred Doppler config: $DOPPLER_CONFIG"
fi

# --- Validate prerequisites ---
if ! command -v doppler &>/dev/null; then
  error "doppler CLI not found. Install: https://docs.doppler.com/docs/install-cli"
  exit 1
fi

if ! command -v fly &>/dev/null; then
  error "fly CLI not found. Install: https://fly.io/docs/flyctl/install/"
  exit 1
fi

# --- Confirm action ---
DOPPLER_PROJECT="${DOPPLER_PROJECT:-yadron}"

info "Syncing secrets:"
info "  Doppler project: $DOPPLER_PROJECT"
info "  Doppler config:  $DOPPLER_CONFIG"
info "  Fly app:         $APP"
echo ""

# Allow non-interactive mode via SYNC_SECRETS_CONFIRM=yes
if [[ "${SYNC_SECRETS_CONFIRM:-}" != "yes" ]]; then
  read -rp "Continue? [y/N] " confirm
  if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
    warn "Aborted."
    exit 0
  fi
fi

# --- Execute sync ---
info "Downloading secrets from Doppler ($DOPPLER_CONFIG)..."

doppler secrets download \
  --project "$DOPPLER_PROJECT" \
  --config "$DOPPLER_CONFIG" \
  --no-file \
  --format env \
| fly secrets import --app "$APP"

info "Secrets synced to Fly app '$APP'."
info "Run 'fly secrets list --app $APP' to verify."
