# PgBouncer sidecar container for Yadron Platform
# Deployed alongside the NestJS API on Fly.io.
# Design refs: §1.5 (always use PgBouncer in transaction mode), §1.13 (Fly.io deploy)
#
# Base image: edoburu/pgbouncer — lightweight Alpine-based PgBouncer image
# with envsubst support for templating configuration at runtime.

FROM edoburu/pgbouncer:1.22.0

# Copy PgBouncer configuration
COPY pgbouncer.ini /etc/pgbouncer/pgbouncer.ini

# The userlist.txt is generated at runtime from environment variables
# via the entrypoint script. If you need a static file for local dev,
# mount or copy it here.
# COPY userlist.txt /etc/pgbouncer/userlist.txt

# Expose the PgBouncer listening port
EXPOSE 6432

# Health check: pgbouncer admin console responds to SHOW VERSION
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD psql -h 127.0.0.1 -p 6432 -U pgbouncer_admin pgbouncer -c "SHOW VERSION;" || exit 1

# The base image entrypoint handles:
# - Generating userlist.txt from DATABASE_URL or DB_USER/DB_PASSWORD env vars
# - Substituting environment variables in pgbouncer.ini
# - Starting pgbouncer with the generated config
