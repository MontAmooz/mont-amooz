#!/usr/bin/env bash
# Restore drill for مُنت‌آموز (MontAmooz).
#
# Proves that the newest SQLite backup of a database actually restores into a
# database with the same tables, row counts and row content:
#
#   scripts/restore-drill.sh [db-file] [backup-dir]
#
# Defaults:
#   db-file     $DATABASE_URL without the "file:" prefix
#   backup-dir  <db-file dir>/backups   (the app_db volume in Docker)
#
# Inside the app container:
#   docker compose exec app /app/scripts/backup-db.sh      # if no backup yet
#   docker compose exec app /app/scripts/restore-drill.sh
#
# The drill never touches the live database: it restores into a throwaway
# directory and compares the restored copy with the backup itself (the live
# database may keep writing during an online backup, so it is not the
# reference). Exit 0 = DRILL OK. A failing drill means: do not trust the
# backups until it is explained.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sqlite_tool() { bun "$script_dir/sqlite-tool.ts" "$@"; }

db_file="${1:-}"
backup_dir="${2:-${BACKUP_DIR:-}}"

if [[ -z "$db_file" && -n "${DATABASE_URL:-}" ]]; then
  db_file="${DATABASE_URL#file:}"
fi
if [[ -z "$db_file" ]]; then
  echo "usage: $0 <db-file> [backup-dir]   (or set DATABASE_URL)" >&2
  exit 2
fi
backup_dir="${backup_dir:-$(dirname "$db_file")/backups}"

# Newest backup: timestamps in the name sort correctly, ls -t is the fallback.
backup_file="$(ls -1t "$backup_dir"/montamooz-*.db 2>/dev/null | head -n 1 || true)"
if [[ -z "$backup_file" ]]; then
  echo "error: no backup found in $backup_dir" >&2
  echo "       create one first: scripts/backup-db.sh${db_file:+ $db_file}" >&2
  exit 1
fi

scratch="$(mktemp -d "${TMPDIR:-/tmp}/montamooz-drill.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT

restored="$scratch/restored.db"

echo "drill: backup   $backup_file"
echo "drill: scratch  $scratch"

# restore-db.sh verifies the backup integrity first and refuses to overwrite an
# existing database; the scratch path is empty, so no --force is needed.
"$script_dir/restore-db.sh" "$backup_file" "$restored"

integrity="$(sqlite_tool integrity "$restored")"
if [[ "$integrity" != "ok" ]]; then
  echo "DRILL FAILED: restored database integrity: $integrity" >&2
  exit 1
fi

if ! comparison="$(sqlite_tool compare "$backup_file" "$restored")"; then
  echo "DRILL FAILED: restored copy differs from the backup:" >&2
  echo "$comparison" >&2
  exit 1
fi

echo "DRILL OK: $backup_file restores identically ${comparison#identical } with integrity ok"
