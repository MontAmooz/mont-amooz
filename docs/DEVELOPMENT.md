# ⚙️ DEVELOPMENT.md — راهنمای محیط توسعه مُنت‌آموز

> وضعیت واقعی کدبیس: **Next.js 16 + Prisma + SQLite + socket.io mini-service**. (راهنمای قدیمی docker-compose/FastAPI در [archive](archive/2026-10-pre-reconciliation/DEVELOPMENT.md) است.)

## پیش‌نیازها

| ابزار | نسخه | چک |
|---|---|---|
| [bun](https://bun.sh) | ≥ 1.3 | `bun --version` |
| Node.js | ≥ 20 | (بون جایگزینش می‌کند، ولی Next به آن نیاز دارد) |
| openssl | هر | برای تولید `AUTH_SECRET` |
| prisma CLI | با bunx | نصب جدا لازم نیست |

## راه‌اندازی (از صفر)

```bash
git clone <remote> mont-amooz && cd mont-amooz   # ریموت در P2 اضافه می‌شود
bun install

cp .env.example .env          # سپس مقادیر واقعی را بگذارید:
#   DATABASE_URL="file:../db/custom.db"
#   AUTH_SECRET=$(openssl rand -hex 32)

bunx prisma db push           # ساخت اسکیمای SQLite
bun prisma/seed.ts            # دادهٔ نمایشی: ۷ کاربر، ۱۴ جزوه، ۵ دوره، ۲۹ اسلات
bun run dev                   # http://localhost:3000
```

سرویس کلاس زنده (پایگاه جدا، فقط وقتی کلاس کار می‌کنید):

```bash
cd mini-services/classroom-service
echo "AUTH_SECRET=$(openssl rand -hex 32)" > .env   # یا همان secret ریشه
bun install && bun run dev                          # :3003
curl localhost:3003/health                          # {"ok":true}
```

⚠️ `AUTH_SECRET` دو سرویس **باید یکی باشد** (بلیت‌های اتاق با همان secret امضا و verify می‌شوند).

## متغیرهای محیطی

| کلید | معنا | جاها |
|---|---|---|
| `DATABASE_URL` | مسیر SQLite — **نسبت به `prisma/schema.prisma`** حل می‌شود | ریشه `.env` |
| `AUTH_SECRET` | کلید HMAC نشست‌ها و بلیت‌ها | ریشه `.env` + `mini-services/classroom-service/.env` |
| `DEMO_CREDENTIALS` | P92.9 — فقط با مقدار `1` راهنمای «حساب نمونه برای تست» روی دیالوگ ورود نمایش داده می‌شود؛ پیش‌فرض خاموش. سرور آن را از `GET /api/v1/config` به کلاینت می‌دهد و استک e2e خودش آن را روشن می‌کند (`tests/e2e/server-main.ts`) | ریشه `.env` |

الگوی کامل: [.env.example](../.env.example)

## سرویس‌ها و پورت‌ها

| سرویس | پورت | راه‌اندازی |
|---|---|---|
| Next.js (فرانت + API) | 3000 | `bun run dev` |
| classroom-service (socket.io) | 3003 | `cd mini-services/classroom-service && bun run dev` |
| Caddy گیت‌وی (اختیاری) | 81 | `caddy run --config Caddyfile` — برای تست WebSocket مرورگر |

اسکریپت‌های `package.json`: `dev`, `build`, `start`, `lint`, `db:push`, `db:generate`, `db:migrate`, `db:reset`.

## گردش کار دیتابیس (SQLite)

```bash
bun run db:push          # اعمال schema.prisma روی db  (accept-data-loss در dev)
bun prisma generate      # بازتولید کلاینت پس از تغییر اسکیما
bun prisma/seed.ts       # بازنشانی دادهٔ نمایشی — پس از هر db push اجرا کنید
bun prisma studio        # مرورگر داده
```

> ریزش داده هنگام `db push` طبیعی است (dev)؛ seed همه‌چیز را برمی‌گرداند.

### مهاجرت‌ها (مسیر اسکیمای پروداکشن)

از `P47`، اسکیمای استقرار فقط از راه مهاجرت‌ها اعمال می‌شود: `prisma/migrations/<name>/migration.sql` به ترتیب نام، هر فایل در یک تراکنش، با ثبت نام و checksum در جدول `_montamooz_migrations` (`scripts/migrate-db.ts`). entrypoint ایمیج پیش از بالا آمدن سرور همیشه مهاجرت‌ها را اجرا می‌کند؛ روی volume خالی، مهاجرت پایه کل اسکیما را می‌سازد.

```bash
# پس از تغییر prisma/schema.prisma، مهاجرت جدید بسازید:
bunx prisma migrate diff --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma --script > /tmp/next-migration.sql
name=$(date +%Y%m%d%H%M%S)_my_change
mkdir -p "prisma/migrations/$name"
mv /tmp/next-migration.sql "prisma/migrations/$name/migration.sql"

# اعمال روی دیتابیس توسعه:
bun scripts/migrate-db.ts db/custom.db

# بررسی هم‌خوانی اسکیما با مهاجرت‌ها (همین چک در build داکر هم هست؛ exit 2 = واگرایی):
bunx prisma migrate diff --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma --exit-code
```

- **هرگز مهاجرت اعمال‌شده را ویرایش نکنید** (checksum mismatch)؛ مهاجرت جدید اضافه کنید.
- دیتابیس قدیمی که با `db push`/`init.sql` ساخته شده تاریخچهٔ مهاجرت ندارد؛ اگر مطمئنید با اولین مهاجرت یکی است، یک بار `bun scripts/migrate-db.ts db/custom.db --baseline` بزنید (وگرنه از بکاپ شروع کنید).
- `db push` برای تکرار سریع لوکال می‌ماند، ولی تغییری که قرار است استقرار پیدا کند **باید** مهاجرت داشته باشد.

### WAL، تایم‌اوت نوشتن و پشتیبان‌گیری

- اپ در اولین اتصال `PRAGMA journal_mode=WAL` را اجرا می‌کند (در فایل دیتابیس ماندگار است) و busy timeout را با پارامتر `socket_timeout` (ثانیه؛ پیش‌فرض ۵) روی هر اتصال استخر تنظیم می‌کند (P40). WAL خواندن و نوشتن را هم‌زمان می‌کند، ولی SQLite در هر لحظه فقط **یک نویسنده** دارد؛ تراکنش‌ها را کوتاه نگه دارید.
- **پشتیبان‌گیری:** با WAL فعال فایل‌های `-wal`/`-shm` هم وجود دارند؛ کپی سادهٔ فایل دیتابیس ناقص/کهنه است. همیشه `scripts/backup-db.sh` (یا `bun scripts/sqlite-tool.ts backup <db> <out>`) را استفاده کنید — CLI سیستمی `sqlite3` دیگر در ایمیج نیست.

## تست (وضعیت فعلی)

- **دستی:** curl برای API (نمونه‌ها در SECURITY/ARCHITECTURE) + مرورگر برای UI
- **کلاس دو-نشسته:** دو پنجرهٔ مرورگر، ورود با `montajebii@montamooz.ir` و `hossein@montamooz.ir`، رفتن به `#/session/<CODE>`، تست چت + تخته
- تست‌های خودکار: واحدها + یکپارچگی با `bun run test` (۵۰۰ تست / ۳۷ فایل) و مرورگری با `bunx playwright test` (۷۹ سناریو) — فرمان‌ها و وضعیت: [TESTING.md](TESTING.md)

## عیب‌یابی

### ⚠️ مهم‌ترین تلهٔ این ریپو: مسیر دیتابیس

`DATABASE_URL="file:./db/custom.db"` **نسبت به `prisma/schema.prisma`** حل می‌شود → یعنی `prisma/db/custom.db`، نه ریشه! اگر stats صفر برگرداند ولی `db/custom.db` پر است، مسیر اشتباه است:

```bash
# درست: از ریشهٔ prisma یک پله برو عقب
DATABASE_URL="file:../db/custom.db"

sqlite3 "file:db/custom.db?mode=ro" "SELECT COUNT(*) FROM Pamphlet;"   # ۱۴ = درست
curl -s localhost:3000/api/v1/stats                                     # pamphlets:14
```

### خطاهای رایج

| علامت | علت | حل |
|---|---|---|
| `EADDRINUSE :::3000` | سرور قبلی زنده است | `pkill -f next-server`؛ در بون گاهی SIGTERM کافی نیست → `kill -9` |
| login همیشه 401 با دادهٔ موجود | سرور به دیتابیس خالی وصل است | تلهٔ مسیر DB بالا |
| بلیت اتاق reject می‌شود | `AUTH_SECRET` دو سرویس یکی نیست | یکی‌شان کنید |
| `sqlitesyntaxerror` بعد از تغییر اسکیما | کلاینت قدیمی | `bun prisma generate` + ری‌استارت dev |
| lint خطای `set-state-in-effect` می‌دهد | قواعد سختگیرانهٔ React Compiler فعلی | شناخته‌شده — دیگر رخ نمی‌دهد (lint ۰ خطا از 2026-11-28) |

### ⚠️ `/tmp` Disk Exhaustion — The Silent Test Killer

**Symptom:** Integration tests fail with mysterious 404s on dynamic routes; CI is green but local is red; failures are order-dependent; server starts but specific routes return HTML 404 pages.

**Cause:** `/tmp` is a 7.7GB tmpfs on this machine. The test helper creates ~200MB app copies per run; artifact tarballs are ~394MB each. After a few days of runs + uploads, `/tmp` fills. The dev server's background route compilation then half-writes files, permanently 404ing affected routes for that server's lifetime (P15 lesson — cost half a day to diagnose).

**Fix:**
```bash
df -h /tmp                          # check
rm -rf /tmp/oeg-test-*              # stale app copies
rm -f /tmp/node_modules-ci.tgz      # leftover tarball
rm -rf /tmp/oeg-seed-* /tmp/seed-*  # stale seed DBs
df -h /tmp                          # verify ≥2GB
```

**Prevention:**
- Test helper auto-checks `/tmp` free space (≥2GB required) — fails fast with clear message
- Test helper auto-cleans `oeg-test-*` dirs older than 24h
- **After every `gh release upload v0.3.0-deps`, run `rm /tmp/node_modules-ci.tgz` immediately** — the tarball has done its job

## قراردادهای کدنویسی

- فرانت: کامپوننت React + TypeScript، **RTL همیشه**، بدون استایل inline (BRAND.md §8)، فقط پالت برند (#DD614C و خانواده‌اش — **آبی/ایندیگو ممنوع**)
- بک: APIها زیر `/api/v1/*`، خطا `{error: "فارسی"}`، کوکی نشست `ma_session`
- مالکیت فایل‌ها: `src/app/api/**` بک‌اند، `src/components/edu/*.tsx` ویوها، `src/lib/{constants,types,format,diff}.ts` مشترک — **دست نزنید**: `src/app/layout.tsx`, `globals.css`, `page.tsx` بدون هماهنگی
- برای تصمیم‌های فنی: اول [DECISIONS.md](DECISIONS.md) و [adr/](adr/) — واگرایی خاموش ممنوع

## عیب‌یابی — بخش تکمیلی: artifacts و پشتیبان

- **آرتیفکت‌های عیب‌یابی** در `.diag/` (gitignored) نگهداری می‌شوند — خروجی تست‌ها،
  گزارش‌های فازها، لاگ‌های CI. **`/tmp` ephemeral است** (tmpfs — با ریبوت پاک می‌شود؛
  در ریبوت 2026-11-01 همهٔ artifacts قبلی از دست رفت). هیچ چیز مهمی آنجا نگذارید.
- **باندل پشتیبان گیت:** `.diag/backup-YYYYMMDD.bundle` — پس از هر فاز بزرگ تازه‌سازی کنید:
  `git bundle create .diag/backup-$(date +%Y%m%d).bundle --all`
- **CI install:** node_modules از release asset `v0.3.0-deps` بازگردانی می‌شود
  ([ADR-0010](adr/0010-ci-install-reliability.md)) — بعد از هر تغییر `bun.lock`،
  artifact را محلی بازسازی و جایگزین کنید، وگرنه CI وابستگی‌های کهنه می‌بیند. از 2026-12-17 (`P59`) ورک‌فلوها پس از بازیابی artifact خودشان `bunx prisma generate` را از اسکیمای ریپو اجرا می‌کنند، پس تغییر schema بازسازی دستی artifact نمی‌خواهد؛ فقط تغییر `bun.lock`/پکیج‌ها.

## مراجع

- [ARCHITECTURE.md](ARCHITECTURE.md) — معماری و ERD
- [CONTRIBUTING.md](CONTRIBUTING.md) — مشارکت (همهٔ نقش‌ها)
- [archive/2026-10-pre-reconciliation/worklog-legacy.md](archive/2026-10-pre-reconciliation/worklog-legacy.md) — قرارداد کامل API v1/v2
