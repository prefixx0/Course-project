#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   bash scripts/restore.sh backups/bank_is_YYYYMMDD_HHMMSS.dump bank_is_restored localhost 5432 postgres
DUMP_FILE="${1:?dump file required}"
TARGET_DB="${2:-bank_is_restored}"
HOST="${3:-localhost}"
PORT="${4:-5432}"
USER="${5:-postgres}"

echo "Creating target DB (if not exists): ${TARGET_DB}"
createdb -h "$HOST" -p "$PORT" -U "$USER" "$TARGET_DB" 2>/dev/null || true

echo "Restoring ${DUMP_FILE} -> ${TARGET_DB}"
pg_restore -h "$HOST" -p "$PORT" -U "$USER" -d "$TARGET_DB" -v "$DUMP_FILE"
echo "Done."
