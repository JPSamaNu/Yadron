#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Unix wrapper for the OpenAPI client regenerator (task 10.6).
#
# Delegates to the cross-platform Node implementation under the same
# folder. CI pipelines and developer shells can invoke this directly
# without relying on npm-script shorthands.
#
# Environment overrides (optional):
#   API_BASE_URL=https://api.yadron.dev ./scripts/generate-openapi-client.sh
# -----------------------------------------------------------------------------
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}/.."

exec corepack pnpm exec node scripts/generate-openapi-client.mjs
