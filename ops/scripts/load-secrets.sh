#!/usr/bin/env bash
# load-secrets.sh — Inject secrets from Doppler into the current shell or
# a child process for local development.
#
# Usage:
#   source ./ops/scripts/load-secrets.sh          # export into current shell
#   ./ops/scripts/load-secrets.sh <command>       # run command with secrets
#
# Examples:
#   ./ops/scripts/load-secrets.sh pnpm -C apps/api start:dev
#   ./ops/scripts/load-secrets.sh turbo run dev
#   source ./ops/scripts/load-secrets.sh && pnpm -C apps/api start:dev
#
# Prerequisites:
#   - doppler CLI installed and authenticated (`doppler login`)
#   - Doppler project linked (`doppler setup` in repo root, or DOPPLER_PROJECT set)
#
# Design refs: §1.20 (secrets management)
# Requirements: 23.6 — no service reads process.env directly; all config
#   flows through ConfigService. This script ensures the env is populated
#   before the process boots so ConfigService's zod validation passes.
#
# When no command is provided and the script is sourced, it exports all
# Doppler secrets into the current shell session. When a command is
# provided, it delegates to `doppler run` which handles the injection
# without polluting the parent shell.

set -euo pipefail

DOPPLER_PROJECT="${DOPPLER_PROJECT:-yadron}"
DOPPLER_CONFIG="${DOPPLER_CONFIG:-dev}"

# --- Validate prerequisites ---
if ! command -v doppler &>/dev/null; then
  echo "[error] doppler CLI not found." >&2
  echo "        Install: https://docs.doppler.com/docs/install-cli" >&2
  if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
    exit 1
  else
    return 1
  fi
fi

# --- If arguments provided, delegate to `doppler run` ---
if [[ $# -gt 0 ]]; then
  exec doppler run \
    --project "$DOPPLER_PROJECT" \
    --config "$DOPPLER_CONFIG" \
    -- "$@"
fi

# --- If sourced with no arguments, export secrets into current shell ---
if [[ "${BASH_SOURCE[0]}" != "${0}" ]]; then
  echo "[info] Loading secrets from Doppler (project=$DOPPLER_PROJECT, config=$DOPPLER_CONFIG)..."

  # Download as env format and export each line
  while IFS='=' read -r key value; do
    # Skip empty lines and comments
    [[ -z "$key" || "$key" == \#* ]] && continue
    export "$key=$value"
  done < <(doppler secrets download \
    --project "$DOPPLER_PROJECT" \
    --config "$DOPPLER_CONFIG" \
    --no-file \
    --format env 2>/dev/null)

  echo "[info] Secrets loaded. Run your app normally (e.g. pnpm -C apps/api start:dev)."
else
  # Script executed directly with no arguments — show usage
  echo "Usage:"
  echo "  source ./ops/scripts/load-secrets.sh          # export into current shell"
  echo "  ./ops/scripts/load-secrets.sh <command>       # run command with secrets"
  echo ""
  echo "Examples:"
  echo "  ./ops/scripts/load-secrets.sh pnpm -C apps/api start:dev"
  echo "  ./ops/scripts/load-secrets.sh turbo run dev"
  echo ""
  echo "Environment:"
  echo "  DOPPLER_PROJECT=$DOPPLER_PROJECT"
  echo "  DOPPLER_CONFIG=$DOPPLER_CONFIG"
fi
