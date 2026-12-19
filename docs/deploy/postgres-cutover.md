# راهنمای Cutover به PostgreSQL (اجرای آزمایشی)

> برنچ کار: `chore/pg-cutover-dry-run` (worktree: `../open-edu-worktrees/pg-cutover`).
> این سند کل روند cutover به PostgreSQL را ثبت می‌کند: پیش‌نیازها، بکاپ، export/import، اعتبارسنجی، rollback و برآورد downtime.
> چک‌اوت اصلی روی SQLite می‌ماند: مسیر PostgreSQL فقط در یک کپی scratch جداگانه اجرا می‌شود.

## ۱. پیش‌نیازها (preflight)

- ابزارها: `docker`، `bun`، `node` (شامل Prisma CLI در `node_modules/.bin/prisma`).
- قاعدهٔ پورت: PostgreSQL از یک پورت آزاد، غیر از ۵۴۳۲ و ۵۵۴۳۲ استفاده می‌کند (در این اجرا: `127.0.0.1:55434:5432`).
- حداقل ۲ گیگابایت فضای `/tmp` (`df -h /tmp`).
- چک‌اوت اصلی تمیز و `bun run lint` / `bun run test` سبز (روی SQLite).

## ۲. راه‌اندازی نمونهٔ PostgreSQL

```bash
docker run -d --rm --name montamooz-cutover-pg \
  -e POSTGRES_PASSWORD=test -e POSTGRES_DB=montamooz_cutover_test \
  -p 127.0.0.1:55434:5432 postgres:16
```

نام دیتابیس باید شامل `test` باشد (اعتبارسنجی `TEST_DATABASE_URL` در `tests/helpers/server.ts`).

بررسی آماده بودن:

```bash
docker exec montamooz-cutover-pg pg_isready -U postgres -d montamooz_cutover_test
```

## ۳. کپی اپ + تغییر provider + مایگریشن baseline پستگرس

```bash
T=/tmp/opencode/pg-cutover-dry
rsync -a --exclude=node_modules --exclude=.next --exclude=db --exclude=test-results \
  --exclude='*.log' --exclude=design-explorations --exclude=.git ./ "$T/"
rsync -a node_modules/ "$T/node_modules/"
cd "$T"
sed -i 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma
printf 'provider = "postgresql"\n' > prisma/migrations/migration_lock.toml
rm -rf prisma/migrations/2026*   # حذف مایگریشن‌های با سینتکس SQLite
mkdir -p prisma/migrations/20261219000000_postgres_baseline
./node_modules/.bin/prisma migrate diff \
  --from-empty --to-schema-datamodel prisma/schema.prisma --script \
  > prisma/migrations/20261219000000_postgres_baseline/migration.sql
```

## ۴. ساخت Prisma client و `prisma migrate deploy`

```bash
cd "$T"
export DATABASE_URL="postgres://postgres:test@127.0.0.1:55434/montamooz_cutover_test"
./node_modules/.bin/prisma generate
./node_modules/.bin/prisma migrate deploy
```

## ۵. ایمپورت دادهٔ seed

دادهٔ SQLite (فایل `db/custom.db`) به INSERTهای PostgreSQL تبدیل می‌شود:

```bash
cd /home/mompateji/GitM0nt/open-edu-git
bun scripts/export-to-pg.ts db/custom.db --counts /tmp/opencode/counts.tsv > /tmp/opencode/data.sql
```

ایمپورت در PostgreSQL (FK چک خاموش، در یک تراکنش):

```bash
{ echo "BEGIN;"; echo "SET LOCAL session_replication_role = replica;"; cat /tmp/opencode/data.sql; echo "COMMIT;"; } \
  | docker exec -i montamooz-cutover-pg psql -U postgres -d montamooz_cutover_test -v ON_ERROR_STOP=1 -q
```

گزینهٔ جایگزین: `DATABASE_URL="postgres://postgres:test@127.0.0.1:55434/montamooz_cutover_test" bun prisma/seed.ts` (اسکریپت seed همان داده را می‌سازد).

## ۶. اعتبارسنجی

مقایسهٔ مجموعهٔ جدول‌ها و تعداد ردیف‌ها (با `counts.tsv` خروجی SQLite):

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

کوئری نمونه:

```bash
docker exec montamooz-cutover-pg psql -U postgres -d montamooz_cutover_test -c \
  'SELECT (SELECT COUNT(*) FROM "User") AS users, (SELECT COUNT(*) FROM "Pamphlet") AS pamphlets, (SELECT COUNT(*) FROM "PamphletVersion") AS versions;'
```

## ۷. تست‌ها

تست‌های integration در حالت PostgreSQL (روش موجود، `docs/TESTING.md §6`):

```bash
cd "$T"
TEST_PORT=3210 \
TEST_DATABASE_URL="postgres://postgres:test@127.0.0.1:55434/montamooz_cutover_test" \
AUTH_SECRET="cutover-dry-run-secret-at-least-32-bytes" \
bunx vitest run tests/integration
```

فلوهای کلیدی e2e (Playwright؛ اپ روی ۳۰۰۲، گیت‌وی روی ۳۱۰۰):

```bash
cd /home/mompateji/GitM0nt/open-edu-git
TEST_DATABASE_URL="postgres://postgres:test@127.0.0.1:55434/montamooz_cutover_test" \
AUTH_SECRET="cutover-dry-run-secret-at-least-32-bytes" \
bunx playwright test smoke auth home library courses exams
```

گیت‌های محلی:

```bash
bash scripts/ci-local.sh --fast
```

## ۸. Rollback

- `DATABASE_URL` را در `.env` برگردان تا اپ بدون هیچ تغییری دوباره به SQLite نگاه کند.
- حذف نمونهٔ PostgreSQL: `docker rm -f montamooz-cutover-pg`.
- دور انداختن دیتابیس cutover: `docker exec montamooz-cutover-pg psql -U postgres -c 'DROP DATABASE montamooz_cutover_test;'` و ساخت دوباره.

## ۹. برآورد downtime

- خود cutover (تعویض اسکیما/داده): **~۲ تا ۵ دقیقه** (فقط تعویض دیتابیس بدون restart اپ؛ به‌علاوهٔ ۱ تا ۲ دقیقه راه‌اندازی دوبارهٔ اپ).
- اعتبارسنجی کامل (تست‌ها + e2e) جدا از cutover اجرا می‌شود (چند دقیقه تا چند ده دقیقه).
