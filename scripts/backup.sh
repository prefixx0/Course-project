#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   bash scripts/backup.sh bank_is localhost 5432 postgres
DB_NAME="${1:-bank_is}"
HOST="${2:-localhost}"
PORT="${3:-5432}"
USER="${4:-postgres}"

mkdir -p backups
TS=$(date +"%Y%m%d_%H%M%S")
FILE="backups/${DB_NAME}_${TS}.dump"

echo "Backing up ${DB_NAME} -> ${FILE}"
pg_dump -h "$HOST" -p "$PORT" -U "$USER" -F c -b -v -f "$FILE" "$DB_NAME"
echo "Done."
