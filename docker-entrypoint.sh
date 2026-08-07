#!/bin/sh
# Applies migrations (and optionally the seed) before handing control to the
# application, so a fresh container comes up with a schema that matches the code.
set -e

echo "[entrypoint] applying migrations"
node dist/infrastructure/database/migrate.js

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[entrypoint] seeding database (users + dummy data if empty)"
  node dist/infrastructure/database/seed.js
fi

exec "$@"
