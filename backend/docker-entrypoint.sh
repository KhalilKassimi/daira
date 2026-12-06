#!/bin/sh
# DAIRA v2 API entrypoint. Secrets come from Fly secrets (never baked in the image).
set -e
PB=/pb/pocketbase
ARGS="--dir=/pb/pb_data --hooksDir=/pb/pb_hooks --migrationsDir=/pb/pb_migrations"

# PocketBase admin UI (/_/) superuser: created ONCE, on an empty database, by
# migration 1790000005 (from PB_SUPERUSER_EMAIL / PB_SUPERUSER_PASSWORD).
# No upsert here: it ran at every wake-up and reset the superuser's email,
# password and MFA setup (docs/SMTP-MFA.md).

# Committed migrations are applied on start; --automigrate=0 so the admin UI
# never generates new migration files in production. Hooks are not watched.
exec $PB serve --http=0.0.0.0:8080 $ARGS --automigrate=0 --hooksWatch=0 \
  --origins="${DAIRA_ORIGINS:-*}"
