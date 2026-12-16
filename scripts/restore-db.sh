#!/usr/bin/env bash
# Guarded SQLite restore for مُنت‌آموز (MontAmooz).
#
#   scripts/restore-db.sh <backup-file> [db-file] [--force]
#
# Defaults:
#   db-file  $DATABASE_URL without the "file:" prefix
#
# Refuses to overwrite an existing database unless --force is given. The app
# must be stopped first; with Docker:
#
#   docker compose stop app
#   docker compose run --rm --entrypoint /app/scripts/restore-db.sh \
#     app /app/data/backups/montamooz-YYYYMMDD-HHMMSS.db --force
#   docker compose start app
#
# The current database (and its -wal/-shm files) is moved aside, never deleted.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sqlite_tool() { bun "$script_dir/sqlite-tool.ts" "$@"; }

force=false
args=()
for arg in "$@"; do
  case "$arg" in
    --force) force=true ;;
    *) args+=("$arg") ;;
  esac
done

backup_file="${args[0]:-}"
db_file="${args[1]:-}"

if [[ -z "$db_file" && -n "${DATABASE_URL:-}" ]]; then
  db_file="${DATABASE_URL#file:}"
fi
if [[ -z "$backup_file" || -z "$db_file" ]]; then
  echo "usage: $0 <backup-file> [db-file] [--force]   (or set DATABASE_URL)" >&2
  exit 2
fi
if [[ ! -f "$backup_file" ]]; then
  echo "error: backup not found: $backup_file" >&2
  exit 1
fi
if [[ -f "$db_file" && "$force" != true ]]; then
  echo "error: refusing to overwrite existing database: $db_file" >&2
  echo "       stop the app first, then re-run with --force" >&2
  exit 1
fi

if ! sqlite_tool integrity "$backup_file" >/dev/null; then
  echo "error: backup is corrupt: $backup_file" >&2
  exit 1
fi

stamp="$(date +%Y%m%d-%H%M%S)"
if [[ -f "$db_file" ]]; then
  mv "$db_file" "$db_file.before-restore-$stamp"
fi
# A stale WAL next to a replaced database can corrupt the restored data, so the
# sidecars are moved aside even when the main database file is already absent.
for sidecar in "$db_file-wal" "$db_file-shm"; do
  if [[ -f "$sidecar" ]]; then
    mv "$sidecar" "$sidecar.before-restore-$stamp"
  fi
done

sqlite_tool backup "$backup_file" "$db_file"
echo "restored: $backup_file -> $db_file"
