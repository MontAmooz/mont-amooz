#!/usr/bin/env bash
# PostgreSQL migration rehearsal for مُنت‌آموز (MontAmooz) — ADR-0002/ADR-0015.
#
# Proves the whole data path against a real PostgreSQL server without switching
# the app: build a seeded SQLite source, generate the PostgreSQL DDL from the
# same Prisma schema (provider switched), export every table, import it in one
# transaction and validate the table set and row counts.
#
#   scripts/pg-rehearsal.sh
#
# Requires docker (the postgres image, default postgres:16) and a free /tmp.
# The running app's client is NOT regenerated: running the app and the test
# suite on PostgreSQL is the W3 task (it needs a regenerated client).
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/.." && pwd)"
PG_IMAGE="${PG_IMAGE:-postgres:16}"
container="montamooz-pg-rehearsal-$$"
work="$(mktemp -d "${TMPDIR:-/tmp}/montamooz-pg.XXXXXX")"

cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

command -v docker >/dev/null || { echo "error: docker is required" >&2; exit 1; }

echo "rehearsal: starting $PG_IMAGE"
docker run -d --rm --name "$container" \
  -e POSTGRES_PASSWORD=rehearsal -e POSTGRES_DB=montamooz "$PG_IMAGE" >/dev/null

echo "rehearsal: waiting for postgres"
ready=false
for _ in $(seq 1 60); do
  if docker exec "$container" pg_isready -U postgres -d montamooz -q 2>/dev/null; then ready=true; break; fi
  sleep 1
done
$ready || { echo "error: postgres did not become ready" >&2; exit 1; }

cd "$repo_root"

# 1. Source: the current SQLite schema + the verified demo seed fixture.
echo "rehearsal: building the SQLite source (db push + seed)"
export DATABASE_URL="file:$work/source.db"
export AUTH_SECRET="${AUTH_SECRET:-rehearsal-secret-at-least-32-bytes-long!}"
export UPLOADS_DIR="$work/uploads"
bunx prisma db push --skip-generate --accept-data-loss >/dev/null
bun prisma/seed.ts >/dev/null

# 2. PostgreSQL DDL from the same schema with only the provider switched.
echo "rehearsal: creating the PostgreSQL schema"
sed 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma > "$work/schema.pg.prisma"
./node_modules/.bin/prisma migrate diff \
  --from-empty --to-schema-datamodel "$work/schema.pg.prisma" --script > "$work/schema.pg.sql"
docker exec -i "$container" psql -U postgres -d montamooz -v ON_ERROR_STOP=1 -q < "$work/schema.pg.sql"

# 3. Export every table (values converted to PostgreSQL literals).
echo "rehearsal: exporting SQLite data"
bun scripts/export-to-pg.ts "$work/source.db" --counts "$work/counts.tsv" > "$work/data.sql"

# 4. Import in one transaction with FK triggers off. The rehearsal server is a
# superuser; the real migration runs in a maintenance window with the same
# privilege (row order across tables is then irrelevant).
echo "rehearsal: importing into PostgreSQL"
{
  echo "BEGIN;"
  echo "SET LOCAL session_replication_role = replica;"
  cat "$work/data.sql"
  echo "COMMIT;"
} | docker exec -i "$container" psql -U postgres -d montamooz -v ON_ERROR_STOP=1 -q

# 5. Validate: same table set, same row count per table.
echo "rehearsal: validating"
cut -f1 "$work/counts.tsv" | sort > "$work/sqlite-tables.txt"
docker exec -i "$container" psql -U postgres -d montamooz -tA \
  -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename" > "$work/pg-tables.txt"
if ! diff -u "$work/sqlite-tables.txt" "$work/pg-tables.txt"; then
  echo "error: table sets differ between SQLite and PostgreSQL" >&2
  exit 1
fi
checked=0
while IFS=$'\t' read -r table expected; do
  # no -i here: psql must not consume the counts file on stdin
  actual="$(docker exec "$container" psql -U postgres -d montamooz -tA -c "SELECT COUNT(*) FROM \"$table\"")"
  if [[ "$actual" != "$expected" ]]; then
    echo "error: row count mismatch for $table: sqlite=$expected postgres=$actual" >&2
    exit 1
  fi
  checked=$((checked + 1))
done < "$work/counts.tsv"

echo "REHEARSAL OK: $(wc -l < "$work/sqlite-tables.txt") tables, $checked tables with matching row counts"
