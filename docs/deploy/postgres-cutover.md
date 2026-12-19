# PostgreSQL Cutover Runbook — PostgreSQL 전환 드라이 러너

> 작업 브랜치: `chore/pg-cutover-dry-run` (worktree: `../open-edu-worktrees/pg-cutover`).
> 이 문서는 PostgreSQL cutover의 전체 절차(사전 조건, 백업, export/import, 검증, 롤백, 다운타임 추정)를 기록한다.
> 메인 checkout은 SQLite를 유지한다: PostgreSQL 경로는 별도 scratch 복사에서만 실행한다.

## ۱. 사전 조건 (preflight)

- 도구: `docker`, `bun`, `node` (Prisma CLI 포함 `node_modules/.bin/prisma`).
- 포트 규칙: PostgreSQL은 **5432나 55432가 아닌** 무료 포트를 사용한다 (이 실행에서는 `127.0.0.1:55434:5432`).
- `/tmp` 여유 2 GB 이상 (`df -h /tmp`).
- 메인 checkout clean, `bun run lint`/`bun run test` 통과 (SQLite 기준).

## ۲. PostgreSQL 인스턴스 시작

```bash
docker run -d --rm --name montamooz-cutover-pg \
  -e POSTGRES_PASSWORD=test -e POSTGRES_DB=montamooz_cutover_test \
  -p 127.0.0.1:55434:5432 postgres:16
```

DB 이름은 `test`를 포함해야 한다 (`tests/helpers/server.ts`의 `TEST_DATABASE_URL` 검증).

준비:

```bash
docker exec montamooz-cutover-pg pg_isready -U postgres -d montamooz_cutover_test
```

## ۳. 앱 복사 + provider 전환 + PostgreSQL baseline 마이그레이션

```bash
T=/tmp/opencode/pg-cutover-dry
rsync -a --exclude=node_modules --exclude=.next --exclude=db --exclude=test-results \
  --exclude='*.log' --exclude=design-explorations --exclude=.git ./ "$T/"
rsync -a node_modules/ "$T/node_modules/"
cd "$T"
sed -i 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma
printf 'provider = "postgresql"\n' > prisma/migrations/migration_lock.toml
rm -rf prisma/migrations/2026*   # SQLite 문법 마이그레이션 제거
mkdir -p prisma/migrations/20261219000000_postgres_baseline
./node_modules/.bin/prisma migrate diff \
  --from-empty --to-schema-datamodel prisma/schema.prisma --script \
  > prisma/migrations/20261219000000_postgres_baseline/migration.sql
```

## ۴. Prisma client 생성 + `prisma migrate deploy`

```bash
cd "$T"
export DATABASE_URL="postgres://postgres:test@127.0.0.1:55434/montamooz_cutover_test"
./node_modules/.bin/prisma generate
./node_modules/.bin/prisma migrate deploy
```

## ５. 시드 데이터 import

SQLite 소스(`db/custom.db`)를 내보내 PostgreSQL INSERT로 변환:

```bash
cd /home/mompateji/GitM0nt/open-edu-git
bun scripts/export-to-pg.ts db/custom.db --counts /tmp/opencode/counts.tsv > /tmp/opencode/data.sql
```

PostgreSQL로 import (FK 체크 off, 한 트랜잭션):

```bash
{ echo "BEGIN;"; echo "SET LOCAL session_replication_role = replica;"; cat /tmp/opencode/data.sql; echo "COMMIT;"; } \
  | docker exec -i montamooz-cutover-pg psql -U postgres -d montamooz_cutover_test -v ON_ERROR_STOP=1 -q
```

대안: `DATABASE_URL=<위 URL> bun prisma/seed.ts` (seed 스크립트가 같은 데이터 생성).

## ۶. 검증

테이블 집합 + 행 수 비교 (SQLite `counts.tsv`와 PostgreSQL 비교):

```bash
cut -f1 /tmp/opencode/counts.tsv | sort > /tmp/opencode/exp_tables.txt
docker exec montamooz-cutover-pg psql -U postgres -d montamooz_cutover_test \
  -tAc "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename" | sort > /tmp/opencode/got_tables.txt
diff -u /tmp/opencode/exp_tables.txt /tmp/opencode/got_tables.txt
while IFS=$'\t' read -r t n; do
  g=$(docker exec montamooz-cutover-pg psql -U postgres -d montamooz_cutover_test -tAc "SELECT COUNT(*) FROM \"$t\"")
  [ "$g" = "$n" ] || echo "MISMATCH $t expected=$n got=$g"
done < /tmp/opencode/counts.tsv
```

샘플 쿼리:

```bash
docker exec montamooz-cutover-pg psql -U postgres -d montamooz_cutover_test -c \
  'SELECT (SELECT COUNT(*) FROM "User") AS users, (SELECT COUNT(*) FROM "Pamphlet") AS pamphlets, (SELECT COUNT(*) FROM "PamphletVersion") AS versions;'
```

## ۷. 테스트

통합 테스트 PostgreSQL 모드 (기존 절차, `docs/TESTING.md §6`):

```bash
cd "$T"
TEST_PORT=3210 \
TEST_DATABASE_URL="postgres://postgres:test@127.0.0.1:55434/montamooz_cutover_test" \
AUTH_SECRET="cutover-dry-run-secret-at-least-32-bytes" \
bunx vitest run tests/integration
```

키 e2e 플로우 (Playwright; 앱 3002, 게이트웨이 3100):

```bash
cd /home/mompateji/GitM0nt/open-edu-git
TEST_DATABASE_URL="postgres://postgres:test@127.0.0.1:55434/montamooz_cutover_test" \
AUTH_SECRET="cutover-dry-run-secret-at-least-32-bytes" \
bunx playwright test smoke auth home library courses exams
```

로컬 게이트:

```bash
bash scripts/ci-local.sh --fast
```

## ۸. 롤백

- 앱은 변경 없이 SQLite를 바라보도록 `DATABASE_URL`을 복원한다 (`.env`).
- PostgreSQL 인스턴스 제거: `docker rm -f montamooz-cutover-pg`.
- cutover DB 폐기: `docker exec montamooz-cutover-pg psql -U postgres -c 'DROP DATABASE montamooz_cutover_test;'` 후 재생성.

## ۹. 다운타임 추정

- cutover 자체(schema/데이터 교체): **~2–5 دقیقه** (앱 재시작 없이 DB만 교체; 단 앱 재기동 1–2 دقیقه).
- 전체 검증(테스트 + e2e)은 cutover과 별도로 실행한다 (수 분~수십 분).
