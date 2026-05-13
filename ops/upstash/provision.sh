#!/usr/bin/env bash
# =============================================================================
# Upstash Redis Provisioning Script (Placeholder)
#
# Task 12.7 · Design refs: §1.14, §1.15 · Requirement: 28.1
#
# NOTE: Actual provisioning is done via the Upstash Console or CLI manually.
# This script documents the CLI commands for reference and can be used as a
# starting point for automation once the Upstash CLI is installed.
#
# Prerequisites:
#   - Install Upstash CLI: https://github.com/upstash/cli
#   - Authenticate: upstash auth login
#
# Usage:
#   ./ops/upstash/provision.sh [environment]
#   Environments: dev | staging | prod (default: dev)
# =============================================================================

set -euo pipefail

ENV="${1:-dev}"
DB_NAME="yadron-redis-${ENV}"
REGION="us-east-1"

echo "============================================="
echo " Upstash Redis Provisioning — ${ENV}"
echo "============================================="
echo ""
echo "Database name : ${DB_NAME}"
echo "Region        : ${REGION}"
echo "Eviction      : noeviction (recommended)"
echo ""

# ---------------------------------------------------------------------------
# Step 1: Create the Redis database
# ---------------------------------------------------------------------------
echo "--- Step 1: Create database ---"
echo ""
echo "Run the following command to create the database:"
echo ""
echo "  upstash redis create --name ${DB_NAME} --region ${REGION}"
echo ""
echo "Expected output:"
echo "  Database created successfully."
echo "  Endpoint: us1-xxxxx-12345.upstash.io:6379"
echo "  Password: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
echo "  REST URL: https://us1-xxxxx-12345.upstash.io"
echo "  REST Token: AXxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
echo ""

# ---------------------------------------------------------------------------
# Step 2: Retrieve connection details
# ---------------------------------------------------------------------------
echo "--- Step 2: Retrieve connection URL ---"
echo ""
echo "After creation, build the REDIS_URL:"
echo ""
echo "  REDIS_URL=rediss://default:<password>@<endpoint>"
echo ""
echo "Example:"
echo "  REDIS_URL=rediss://default:abc123token@us1-mango-12345.upstash.io:6379"
echo ""
echo "The 'rediss://' scheme (double s) enables TLS — required for Upstash."
echo "ioredis parses TLS + SNI + AUTH directly from this URL format."
echo ""

# ---------------------------------------------------------------------------
# Step 3: Set environment variables
# ---------------------------------------------------------------------------
echo "--- Step 3: Set env vars ---"
echo ""

if [ "${ENV}" = "dev" ]; then
  echo "For local development, use the Docker Redis container instead:"
  echo ""
  echo "  REDIS_URL=redis://127.0.0.1:6379"
  echo ""
  echo "Start it with:"
  echo "  docker compose -f ops/docker/docker-compose.dev.yml up -d redis"
  echo ""
elif [ "${ENV}" = "staging" ] || [ "${ENV}" = "prod" ]; then
  echo "Set secrets in Fly.io:"
  echo ""
  echo "  fly secrets set REDIS_URL=\"rediss://default:<password>@<host>:6379\" --app yadron-api-${ENV}"
  echo "  fly secrets set REDIS_TOKEN=\"<rest-api-token>\" --app yadron-api-${ENV}"
  echo ""
  echo "Or for future AWS deployment, use SSM Parameter Store:"
  echo ""
  echo "  aws ssm put-parameter \\"
  echo "    --name \"/yadron/${ENV}/REDIS_URL\" \\"
  echo "    --type SecureString \\"
  echo "    --value \"rediss://default:<password>@<host>:6379\""
  echo ""
fi

# ---------------------------------------------------------------------------
# Step 4: Configure recommended settings
# ---------------------------------------------------------------------------
echo "--- Step 4: Configure settings (via Upstash Console) ---"
echo ""
echo "After creation, verify these settings in the Upstash Console:"
echo ""
echo "  - Eviction policy : noeviction"
echo "    (BullMQ job metadata must not be silently evicted)"
echo ""
echo "  - Max memory       : 256 MB (free tier) or 1 GB (Pro)"
echo "    (Monitor usage via Upstash dashboard)"
echo ""
echo "  - TLS              : Enabled (always on, cannot be disabled)"
echo ""
echo "  - Persistence      : Enabled (default)"
echo "    (Required for BullMQ at-least-once delivery guarantee)"
echo ""

# ---------------------------------------------------------------------------
# Step 5: Verify connectivity
# ---------------------------------------------------------------------------
echo "--- Step 5: Verify connectivity ---"
echo ""
echo "Test the connection from your local machine:"
echo ""
echo "  redis-cli -u \"rediss://default:<password>@<host>:6379\" --tls PING"
echo ""
echo "Or start the API and check the health endpoint:"
echo ""
echo "  curl http://localhost:3000/healthz"
echo ""
echo "The /healthz response includes Redis connectivity status."
echo ""

# ---------------------------------------------------------------------------
# Step 6: Namespace isolation (multi-environment on shared Redis)
# ---------------------------------------------------------------------------
echo "--- Step 6: Queue namespace isolation ---"
echo ""
echo "If sharing a single Upstash instance across environments, set"
echo "QUEUE_PREFIX per environment to isolate BullMQ keys:"
echo ""
echo "  staging: QUEUE_PREFIX=bull:staging"
echo "  prod:    QUEUE_PREFIX=bull:prod"
echo ""
echo "This prevents queue collisions. See .env.example for details."
echo ""

echo "============================================="
echo " Done. Review the steps above and execute"
echo " them manually via the Upstash Console or CLI."
echo "============================================="
