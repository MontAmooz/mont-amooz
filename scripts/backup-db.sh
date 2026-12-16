#!/usr/bin/env bash
# Online SQLite backup for مُنت‌آموز (MontAmooz).
#
# Works inside the app container (DATABASE_URL is set there) or against any
# mounted SQLite file:
#
#   scripts/backup-db.sh [db-file] [backup-dir]
#
# Defaults:
#   db-file     $DATABASE_URL without the "file:" prefix
#   backup-dir  <db-file dir>/backups   (inside the app_db volume in Docker)
#   retention   BACKUP_KEEP newest files (default 14)
#
# Uses the bun:sqlite online backup (safe while the app is writing), then
# verifies the copy with PRAGMA integrity_check before keeping it.
set -euo pipefail

umask 077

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
if [[ ! -f "$db_file" ]]; then
  echo "error: database not found: $db_file" >&2
  exit 1
fi

backup_dir="${backup_dir:-$(dirname "$db_file")/backups}"
mkdir -p "$backup_dir"

stamp="$(date +%Y%m%d-%H%M%S)"
out="$backup_dir/montamooz-$stamp.db"

# The tool writes the snapshot with VACUUM INTO and integrity-checks it;
# on any failure it exits non-zero and leaves no partial file behind.
sqlite_tool backup "$db_file" "$out"

keep="${BACKUP_KEEP:-14}"
if [[ "$keep" =~ ^[0-9]+$ ]] && (( keep > 0 )); then
  # shellcheck disable=SC2012 # timestamped names sort correctly with ls -t
  ls -1t "$backup_dir"/montamooz-*.db 2>/dev/null | tail -n "+$((keep + 1))" | xargs -r rm -f --
fi

echo "backup written: $out"
