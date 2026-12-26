# 🚢 DEPLOYMENT.md — استقرار پروداکشن

> **وضعیت: گام ۱ پیاده شد (2026-12-12) — Docker + Docker Compose + SQLite (self-hosted).**
> مراحل PostgreSQL / MinIO / VPS هنوز طرح هستند (§8). راهنمای اجرای واقعی: §9.
> توسعهٔ لوکال همچنان با `bun run dev` است.

## 1. وضعیت فعلی

- استقرار: **گام ۱ آماده است** — `Dockerfile` چندمرحله‌ای (standalone)، `docker-compose.yml` (app + classroom + OCR worker + Caddy)، بکاپ/ریستور SQLite. داده‌ها در named volumeها می‌مانند.
- دیتابیس: SQLite فایل (PostgreSQL مهاجرت نشده — ADR-0002)، پرداخت mock.
- نیازمندی واقعی استقرار عمومی: پس از e-namad و آماده‌شدن محتوای واقعی.

## 2. معماری هدف (طرح)

```
                    ┌────────────── VPS ایرانی (ArvanCloud / Asiatech) ──────────────┐
کاربر ── HTTPS ──►  │  Caddy (TLS خودکار Let's Encrypt، گیت‌وی)                       │
                    │    ├─ /            → app (Next.js standalone، Docker)          │
                    │    └─ /?XTransformPort=3003 → classroom (socket.io، Docker)    │
                    │  postgres:16 (volume + بکاپ روزانه pg_dump)                     │
                    │  minio (فایل جزوه‌ها/ویدیوها، volume)                            │
                    └────────────────────────────────────────────────────────────────┘
```

- میزبان: **VPS ایرانی** (تأخیر کم + انطباق مقرراتی) — ArvanCloud یا Asiatech.
- کنتینرها با **Docker Compose** (تک‌سرور)؛ Kubernetes برای بعد از رشد.
- دامنه + SSL با Caddy (Let's Encrypt خودکار).

## 3. Dockerfile (پیاده‌شده)

`Dockerfile` چندمرحله‌ای است: `deps` (نصب قفل‌شده + `prisma generate`) → `build` (Next.js standalone + چک هم‌خوانی مهاجرت‌ها با اسکیما) → `runtime` (پایهٔ مشترک اپ و worker: کاربر غیر root `bun`؛ بدون apt — `ca-certificates` از خودِ `oven/bun:1-slim` می‌آید و کارهای SQLite با `bun:sqlite` انجام می‌شود) → `worker` / `run`.

- تصویر app: `output: "standalone"` (next.config.ts) + کپی صریح Prisma runtime (`.prisma` و `@prisma/client`) چون bundler آن‌ها را trace نمی‌کند.
- entrypoint: مهاجرت‌های `prisma/migrations` را با `bun scripts/migrate-db.ts` اعمال می‌کند (تراکنشی، با checksum؛ روی volume خالی کل اسکیما از مهاجرت پایه ساخته می‌شود)؛ `SEED_DEMO=true` (فقط صریح و فقط اولین بوت) دادهٔ نمایشی می‌ریزد؛ سپس `bun server.js`.
- سرویس کلاس همان Dockerfile با target جداگانه است: `docker build --target classroom .` (`bun index.ts` روی :3003).
- **stage worker (P31.8):** از `runtime` ارث می‌برد و فقط چیزهایی را اضافه می‌کند که خروجی standalone ندارد: `poppler-utils` (رندر صفحهٔ PDF)، `sharp` + باینری‌های پلتفرمی `@img/*` (نیتیو؛ قابل bundle نیست) و خودِ `mini-services/ocr-worker`. entrypoint در Compose بازنویسی می‌شود: `bun mini-services/ocr-worker/index.ts`.
- هیچ secretی در ایمیج نیست؛ `.env` در `.dockerignore` است.

## 4. docker-compose.yml (پیاده‌شده)

چهار سرویس: `app` (Next.js)، `ocr-worker` (پردازش ناهمگام OCR)، `classroom` (socket.io)، `caddy` (گیت‌وی/TLS). همه `restart: unless-stopped`.

- volumeها: `app_db` → `/app/data` (دیتابیس + بکاپ‌ها)، `app_uploads` → `/app/uploads` (پیوست‌ها/تصاویر)، `caddy_data` → `/data` (گواهی TLS)، `caddy_config` → `/config` (کانفیگ خودکار Caddy).
- env از `.env` (فایل محلی، هرگز commit نمی‌شود): `AUTH_SECRET` اجباری؛ `APP_DOMAIN` اختیاری (پیش‌فرض HTTP روی :80)؛ `SEED_DEMO` اختیاری؛ `OCR_ENGINE`/`OCR_ENGINE_URL` برای worker.
- **پرچم انتشار قالب‌های جزوه (P93.12):** `PAMPHLET_ENGINE_DISABLE` با فهرست ویرگول‌دار (مثلاً `latex,typst`) قالب‌های وابسته به ابزار (LaTeX و Typst؛ Markdown و HTML همیشه فعال‌اند) را تا تأیید استقرار خاموش نگه می‌دارد: ساخت/نسخهٔ جدید/فورک آن قالب‌ها با خطای ۴۰۰ فارسی رد می‌شود، قابلیت رندر/خروجی آن‌ها خاموش می‌شود و خروجی PDF آن‌ها ۵۰۳ می‌دهد؛ `xelatex` نام مستعار `latex` و `pdf` فقط ابزار Chromium را خاموش می‌کند. `deploy-preflight` این پرچم را گزارش می‌کند. بدون پرچم، قابلیت LaTeX/Typst از روی وجود واقعی `xelatex`/`typst` تشخیص داده می‌شود.
- `DATABASE_URL` داخل کانتینر روی `file:/app/data/montamooz.db` override می‌شود و `COOKIE_SECURE` از `.env` پاس داده می‌شود (پیش‌فرض `false`؛ برای HTTPS واقعی `true` کنید — وگرنه مرورگر کوکی نشست را روی HTTP نمی‌فرستد).
- healthcheck برنامه `/api/v1/health` است (بررسی واقعی دیتابیس؛ 503 وقتی دیتابیس در دسترس نیست).
- پورت‌های عمومی فقط از Caddy: 80 و 443 (443/udp برای HTTP/3). app، classroom و ocr-worker پورت عمومی ندارند.
- `ocr-worker` همان `app_db`/`app_uploads` را mount می‌کند، `depends_on` اپ healthy دارد و healthcheck آن `:3004/health` است (`db`/`engine`/`queued`/`running`؛ 503 اگر دیتابیس یا موتور در دسترس نباشد).

### سرویس OCR worker

- **اجرا:** `docker compose up -d ocr-worker` (یا کل استک). worker از `mini-services/ocr-worker` بالا می‌آید، هر چند ثانیه صف `OcrJob` را چک می‌کند و جاروی نگه‌داشت (P38) را ساعتی یک‌بار در تیک‌های بیکار اجرا می‌کند (`retention` در همان لوپ). `SIGTERM`/`SIGINT`: توقف claim، آزادکردن lease (job به `QUEUED` برمی‌گردد یا اگر cancel خواسته شده بود `CANCELLED` می‌شود)، بستن health server و DB.
- **مسیر hard-grace:** اگر خاتمه از `OCR_SHUTDOWN_GRACE_MS` (۳۰ ثانیه) بیشتر شود (مثلاً موتور به abort پاسخ ندهد)، فرآیند با کد ۱ خارج می‌شود **بدون آزادکردن lease**؛ پس از انقضای lease، sweeper آن job را requeue می‌کند (و بعد از `maxAttempts` با `WORKER_LOST` شکست می‌خورد). به همین دلیل `stop_grace_period: 40s` در Compose تنظیم شده تا Docker قبل از SIGKILL فرصت خاتمهٔ تمیز بدهد.
- **اتصال به موتور محلی:** سرویس OCR روی ماشین GPU نگه‌دارنده اجرا می‌شود (لوکال حالا، VPS بعداً؛ هیچ API ابری انتخاب نشده). در `.env`:
  ```bash
  OCR_ENGINE=http
  OCR_ENGINE_URL=http://host.docker.internal:8123   # موتور روی خودِ هاست داکر (Surya 2.5 روی llama.cpp CUDA)
  ```
  سرویس `ocr-worker` در Compose مقدار `extra_hosts: ["host.docker.internal:host-gateway"]` دارد، بنابراین این نام روی Linux هم بدون تنظیم اضافه resolve می‌شود. اگر موتور داخل همین استک/شبکه باشد از نام سرویسش استفاده کنید (مثلاً `http://ocr-engine:8123`)، و اگر روی هاست دیگری است آدرس واقعی آن را بگذارید. بدون `OCR_ENGINE_URL`، worker در پروداکشن عمداً fail می‌شود (fail closed) و ری‌استارت می‌خورد.
- **بررسی سلامت:** `docker compose ps ocr-worker` (healthcheck روی `:3004/health` داخل کانتینر با timeout ۱۵ ثانیه: DB تا ۵ ثانیه + probe موتور حداکثر ۵ ثانیه) و برای موتور `curl -fsS "$OCR_ENGINE_URL/health"` از جایی که به موتور دسترسی دارد. لاگ‌ها: `docker compose logs -f ocr-worker` (رویدادهای ساخت‌یافته `ocr.worker.*` / `ocr.job.*`).
- **ارزیابی (eval):** هارنس ارزیابی `scripts/ocr-eval.ts` است (P31.9؛ راهنما و آستانه‌ها: `docs/research/ocr-eval-baseline.md`). همان `OCR_ENGINE_URL` را می‌گیرد و دستی روی مجموعهٔ fixture (یا یک مجموعهٔ طلایی از جزوه‌ها) اجرا می‌شود؛ در CI اجرا نمی‌شود (خروجی OCR ذاتی flaky است). نمونه: `OCR_ENGINE_URL=http://host.docker.internal:8123 bun scripts/ocr-eval.ts --engine http`.
- **منابع:** رندر PDF با poppler در ۳۰۰ DPI و نرمال‌سازی با sharp حافظه‌بر است؛ worker تک‌کاره است (یک job در هر لحظه) و یک اتصال SQLite دارد. آن را روی همان هاست دیتابیس/موتور و به‌صورت **یک replica** اجرا کنید (SQLite تک‌هاست است؛ claim اتمیک چند worker را امن می‌کند ولی باندل یک worker کافی است). `/tmp` کانتینر برای فایل‌های موقت رندر باید جا داشته باشد.

## 5. بکاپ و بازیابی

**پیاده‌شده (SQLite):**

- `scripts/sqlite-tool.ts` — تنها نقطهٔ SQLite در ایمیج و اسکریپت‌ها، روی `bun:sqlite` (هیچ `sqlite3` سیستمی یا پکیج Debian لازم نیست):
  ```bash
  bun scripts/sqlite-tool.ts exec <db-file> <sql-file>    # اعمال اسکریپت SQL (init اولین بوت)
  bun scripts/sqlite-tool.ts backup <db-file> <out-file>  # بکاپ آنلاین (VACUUM INTO) + integrity
  bun scripts/sqlite-tool.ts integrity <db-file>          # PRAGMA integrity_check
  ```
- `scripts/backup-db.sh` — بکاپ آنلاین با ابزار بالا (`VACUUM INTO`: اتمیک و امن حین نوشتن، WAL-safe)، فایل timestamped، بررسی `PRAGMA integrity_check` روی کپی، نگهداشت پیش‌فرض ۱۴ فایل (`BACKUP_KEEP`). داخل کانتینر: `docker compose exec app /app/scripts/backup-db.sh` → `/app/data/backups/`.
- `scripts/restore-db.sh` — بازیابی نگهبان‌دار: بدون `--force` روی دیتابیس موجود نمی‌نویسد؛ ابتدا integrity بکاپ را چک می‌کند و دیتابیس فعلی را (با `-wal/-shm`) کنار می‌گذارد، پاک نمی‌کند. اول `docker compose stop app` (دستور کامل در §9).
- `scripts/restore-drill.sh` — **drill خودکار بازیابی**: جدیدترین بکاپ را در یک پوشهٔ موقت ریستور می‌کند و با `sqlite-tool.ts compare` (جدول‌ها، تعداد و digest محتوا) با خود بکاپ مقایسه می‌کند؛ دیتابیس زنده دست نمی‌خورد. اجرا: `docker compose exec app /app/scripts/restore-drill.sh` → `DRILL OK` یا خطا. تست واحد: `tests/unit/restore-drill.test.ts`.
- **تست بازیابی ماهانه** الزامی است (بکاپی که تست نشده، بکاپ نیست) — با drill بالا یا دستی؛ یک کپی خارج از سرور نگه دارید.

**آینده (PostgreSQL):** `pg_dump` روزانه (cron) → آپلود به MinIO با نگهداشت ۳۰ روز + یک کپی خارج از سرور؛ بازیابی `pg_restore` روی دیتابیس خالی + تأیید با `/api/v1/stats`.
RTO هدف: < ۴ ساعت · RPO هدف: < ۲۴ ساعت (فعلاً روزانه کافی است).

## 6. سلامت و پایش

- Health: `GET /api/v1/health` (HTTP 200؛ 503 اگر دیتابیس در دسترس نباشد)، `GET :3003/health` → `{"ok":true}` و `GET :3004/health` برای OCR worker → `{ ok, db, engine, queued, running, version }` (503 اگر دیتابیس یا موتور در دسترس نباشد)
- متریک‌های پایه: `GET /api/v1/metrics` (§6.2؛ P96) — uptime، شمارندهٔ درخواست‌ها/5xx، خلاصهٔ تأخیر و عمق صف OCR؛ بدون PII و `no-store`
- healthcheck در compose برای app، classroom و ocr-worker تعریف شده (هر ۳۰ ثانیه)؛ Caddy خودش probe ندارد؛ ری‌استارت خودکار کانتینر (`restart: unless-stopped`)
- بعداً: Sentry برای خطاها (`PR-3.3`؛ ADR-0017: معوق تا G1)، Prometheus/Grafana برای متریک بازه‌ای/چند-replica (چشم‌انداز DECISIONS v1). متریک‌های پایهٔ فعلی درون‌پروسه‌اند (§6.2، ADR-0025).

### 6.1 لاگ درخواست‌های API (P95، PR-3.1)

هر درخواست `/api/*` پس از پایان پاسخ یک خط JSON به stdout/stderr می‌نویسد (لاگ‌ها در `docker compose logs -f app` دیده می‌شوند):

```json
{"requestId":"trace-42","method":"GET","path":"/api/v1/health","status":503,"durationMs":3.1,"ts":"2026-12-26T10:00:00.000Z","level":"error","event":"http.request"}
```

- فیلدها: `requestId`، `method`، `path` (فقط pathname؛ بدون query/fragment)، `status`، `durationMs` (اندازه‌گیری واقعی از رسیدن درخواست تا پایان پاسخ). سطح `info` برای <400، `warn` برای 4xx (از جمله 403/429 زودهنگام لبه) و `error` برای 5xx. درخواست‌های غیر `/api/*` ثبت نمی‌شوند.
- خطای مدیریت‌نشدهٔ درخواست با `onRequestError` به‌صورت `event: "http.request_error"` و **همان** `requestId` (به‌همراه `routePath`/`routeType`/`errorName` و پیام پاک‌سازی‌شده) ثبت می‌شود.
- `x-request-id` روی پاسخ همهٔ مسیرهای API برمی‌گردد: مقدار سالم ورودی (الگوی `[A-Za-z0-9._-]{1,64}`) حفظ می‌شود و مقدار غایب/نامعتبر با UUID جایگزین می‌شود. همین هدر به route handlerها هم می‌رسد.
- **بدون PII:** query string، بدنه، کوکی، هدر `Authorization`، IP کلاینت، ایمیل یا token در خط لاگ نمی‌آیند؛ لاگر ساخت‌یافته کلیدهای حساس را redact می‌کند و پیام آزاد خطا هم query/email/Bearer/secret را پاک می‌کند.
- مکان نصب: `src/instrumentation.ts` (`register()`) هوک مرکزی `http.Server` را یک‌بار نصب می‌کند؛ نیازی به ویرایش تک‌تک route handlerها نیست و گارد لبهٔ P52 در `src/proxy.ts` دست‌نخورده مانده است (id را همان‌جا هم می‌گذارد).

### 6.2 متریک‌های پایه (P96، PR-3.2، ADR-0025)

`GET /api/v1/metrics` — بدون احراز هویت (مثل `/api/v1/health`)، با `Cache-Control: no-store`، بدون PII. **تحت گارد لبهٔ P52 می‌ماند** (برخلاف health، استثنای rate limit ندارد؛ پایش‌گر با فاصلهٔ چند ثانیه/دقیقه صدا می‌زند، بسیار زیر ۶۰۰ درخواست در ۱۰ ثانیه):

```bash
curl -fsS localhost/api/v1/metrics
```

```json
{
  "ok": true,
  "uptimeSec": 123,
  "requests": { "total": 42, "errors5xx": 1 },
  "latencyMs": { "count": 42, "sumMs": 1234.5, "avgMs": 29.4, "maxMs": 250.1 },
  "ocr": { "queued": 2, "running": 1, "active": 3 }
}
```

- همهٔ اعداد از آغاز پروسهٔ `app` هستند و با ری‌استارت صفر می‌شوند (`requests.total` همهٔ درخواست‌های `/api/*` تمام‌شده، `errors5xx` زیرمجموعهٔ `status >= 500`، `latencyMs` خلاصهٔ `count/sumMs/avgMs/maxMs`). `ocr.active = queued + running` از `OcrJob.status` در دیتابیس (یک `groupBy`).
- اگر کوئری دیتابیس شکست بخورد: `503 { "ok": false, "db": "down" }` با لاگ `metrics.ocr_query_failed` (همان الگوی health).
- محدودیت: تک‌پروسه/تک‌نمونه (استقرار فعلی). برای چند replica یا نرخ خطا/p95 در بازهٔ زمانی، جمع‌آوری بیرونی لازم است (trigger بازنگری در ADR-0025).

## 7. چک‌لیست امنیتی پیش از عمومی‌شدن (از SECURITY.md و ADRها)

- [ ] `AUTH_SECRET` تصادفی ۳۲بایتی، فقط از secret store — نه fallback کد
- [ ] HTTPS اجباری + `COOKIE_SECURE=true` (کوکی `Secure`؛ هدر HSTS را Caddy در `deploy/Caddyfile` می‌فرستد)
- [ ] PostgreSQL: احراز هویت `scram-sha-256`، رمز قوی، بدون پورت عمومی
- [ ] MinIO: کلیدهای تصادفی، bucket policy حداقلی
- [ ] Rate limiting در Caddy
- [ ] حذف حساب‌های نمایشی و دادهٔ seed از پروداکشن
- [ ] `next.config.ts`: `typescript.ignoreBuildErrors: false`

### Cookie `secure` flag

The session cookie's `Secure` attribute is environment-driven via `sessionCookieOptions()` in `src/lib/server/auth.ts`:

- `COOKIE_SECURE=true` → `secure: true` (required for any HTTPS deployment)
- unset or any other value (default) → `secure: false` (local HTTP dev and Playwright e2e)

Login (`Set-Cookie`) and logout (clearing cookie) share the same flags: `httpOnly`, `SameSite=Lax`, `Path=/`, and the same `secure` value.

To enable it for production:
1. Set `COOKIE_SECURE=true` in the production environment (HSTS is sent by Caddy from `deploy/Caddyfile`; `next.config.ts` only adds it when `COOKIE_SECURE=true` at build time)
2. Ensure deployment uses HTTPS (Caddy/nginx auto-SSL)
3. Verify login works over HTTPS and the cookie is sent with `Secure`
4. Keep `COOKIE_SECURE` unset/`false` locally so HTTP dev and e2e keep working

### Security headers

`next.config.ts` adds baseline headers to every route: `Content-Security-Policy` (P51), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, plus `Strict-Transport-Security` only when `COOKIE_SECURE=true` at build time (in the Docker stack Caddy sends HSTS instead). The CSP keeps `'unsafe-inline'` for scripts and styles because Next injects inline bootstrap code (and `'unsafe-eval'` in dev only, for Turbopack HMR); everything else is same-origin (`default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`). A nonce-based CSP is the remaining follow-up.

### Edge flood guard (P52)

`src/proxy.ts` (Next 16 proxy layer) counts API requests per client IP in memory and answers `429` with `Retry-After` past the limit. Defaults: **600 requests / 10 seconds** per IP (`/api/v1/health` is exempt); it is a flood guard, not a UX limit, because Iranian CGNAT puts many users behind one IP. The key comes from `X-Forwarded-For`, which Caddy overwrites with the real peer address (`header_up X-Forwarded-For {remote_host}`) — do not expose the app port directly. Counters are per process (single app container by design).

### Beta rate limits

`POST /api/v1/auth/register`: **10 per hour per IP** (raised from 3 for beta, because Iranian CGNAT commonly puts multiple users behind one IP).
`POST /api/v1/auth/login`: **20 per hour per IP** (raised from 10).

If you see mass 429s on beta launch, check `RateLimitAttempt` table:
```sql
SELECT key, COUNT(*) FROM RateLimitAttempt
WHERE createdAt > datetime('now', '-1 hour')
GROUP BY key ORDER BY COUNT(*) DESC LIMIT 10;
```

### `/tmp` hazard on the dev/test machine

The ephemeral test servers and CI artifact tarballs live in `/tmp` (tmpfs). If integration tests answer mysterious HTML 404s on dynamic routes while CI is green, `/tmp` is probably full — see [DEVELOPMENT.md § `/tmp` Disk Exhaustion](DEVELOPMENT.md#️-tmp-disk-exhaustion--the-silent-test-killer).

## 8. ترتیب اجرا

1. ✅ **Dockerfile + compose محلی (SQLite می‌ماند)** — انجام شد 2026-12-12 (P27).
2. مهاجرت PostgreSQL (ADR-0002) و MinIO (ADR-0007) — طرح.
3. VPS + دامنه + SSL — طرح؛ کانفیگ پروداکشن Caddy (`deploy/Caddyfile`) آماده است.
4. بکاپ خودکار زمان‌بندی‌شده + تست بازیابی ماهانه — اسکریپت‌ها آماده‌اند؛ زمان‌بندی (cron/systemd timer) باقی است.
5. Zarinpal واقعی (P10) → سپس افتتاح عمومی پرداخت‌دار.

## 9. Self-host quick start (پیاده‌شده)

```bash
cp .env.example .env        # اگر هنوز موجود نیست (تسک P25)، .env را دستی بسازید؛ سپس AUTH_SECRET را بگذارید (≥ ۱۶ کاراکتر):
#   AUTH_SECRET=$(openssl rand -hex 32)
# اختیاری: APP_DOMAIN=example.com   → HTTPS خودکار
# اختیاری: SEED_DEMO=true          → فقط برای اولین بوت روی volume خالی (هرگز در پروداکشن)
# اختیاری: OCR_ENGINE_URL=http://host.docker.internal:8123 → worker OCR (بدون آن در پروداکشن fail می‌شود)

bun scripts/deploy-preflight.ts   # env/compose/Caddyfile/disk را قبل از بالا آوردن چک می‌کند (بدون تغییر چیزی)
docker compose up -d --build
docker compose ps           # app باید healthy شود
curl -fsS localhost/api/v1/stats   # از طریق Caddy روی :80
```

- **لاگ‌ها:** `docker compose logs -f app` (یا `classroom` / `caddy`).
- **توقف/حذف:** `docker compose down` (volumeها می‌مانند)؛ `docker compose down -v` داده‌ها را هم پاک می‌کند.
- **داده کجاست:** دیتابیس `app_db:/app/data/montamooz.db`، بکاپ‌ها `/app/data/backups/`، آپلودها `app_uploads:/app/uploads`، گواهی‌ها `caddy_data:/data`، کانفیگ خودکار Caddy در `caddy_config:/config`. برای دیدن از داخل: `docker compose exec app ls -la /app/data`.
- **بکاپ:**

  ```bash
  docker compose exec app /app/scripts/backup-db.sh
  docker compose cp app:/app/data/backups/<file>.db ./backup.db   # کپی خارج از سرور
  ```

- **بازیابی (برنامه باید متوقف باشد):**

  ```bash
  docker compose stop app
  docker compose run --rm --entrypoint /app/scripts/restore-db.sh \
    app /app/data/backups/<file>.db --force
  docker compose start app
  ```

- **HTTPS:** `APP_DOMAIN=example.com` را در `.env` بگذارید، DNS را به سرور بدهید و پورت‌های 80/443 را باز کنید؛ Caddy گواهی را خودکار می‌گیرد (`docker compose up -d caddy`).
- **آپدیت ایمیج:** `git pull && docker compose up -d --build`. مهاجرت‌ها هنگام بالا آمدن اپ خودکار اعمال می‌شوند (تراکنشی؛ مهاجرت شکست‌خورده rollback می‌شود و کانتینر با خطای واضح بالا نمی‌آید). پیش از هر ارتقا بکاپ بگیرید: `docker compose exec app /app/scripts/backup-db.sh`. برای برگشت، ایمیج قبلی را با `docker compose up -d` روی همان volume اجرا کنید (مهاجرت‌های اعمال‌شدهٔ ناشناخته باعث خطای صریح می‌شوند، نه اجرای نیمه‌کاره).
- **healthcheck:** `/api/v1/health` در `docker-compose.yml` برای app و `/health` برای classroom.

## 10. مهاجرت PostgreSQL (ADR-0002/ADR-0015) — rehearsal آماده

وضعیت: **rehearsal خودکار پیاده شد (2026-12-17، `P49`)**؛ اجرای واقعی هنوز انجام نشده (پیش از پرداخت واقعی).

```bash
bash scripts/pg-rehearsal.sh
# REHEARSAL OK: 34 tables, 34 tables with matching row counts
```

`scripts/pg-rehearsal.sh` یک postgres:16 موقت در Docker بالا می‌آورد و **بدون دست زدن به اپ یا دیتابیس فعلی** این مسیر را اثبات می‌کند: ساخت SQLite نمونهٔ seedشده → تولید DDL پستگرس از همان اسکیما (فقط provider عوض می‌شود) → export همهٔ جدول‌ها با `scripts/export-to-pg.ts` (تبدیل BOOLEAN 0/1 و DATETIME میلی‌ثانیه‌ای به timestamp) → import در یک تراکنش → مقایسهٔ مجموعهٔ جدول‌ها و تعداد ردیف هر جدول.

**Runbook اجرای واقعی (W3، هنوز اجرا نشده):**

1. بکاپ کامل SQLite (`scripts/backup-db.sh`) + drill بازیابی (`scripts/restore-drill.sh`) + کپی خارج از سرور.
2. توقف نوشتن (maintenance): `docker compose stop app ocr-worker`؛ classroom هم اگر داده می‌نویسد.
3. `prisma/schema.prisma`: `provider = "postgresql"` + `DATABASE_URL` پستگرس؛ `prisma generate` و بازسازی CI artifact (ADR-0010).
4. DDL: `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script | psql`.
5. داده: `bun scripts/export-to-pg.ts <sqlite> | psql` (با `SET session_replication_role = replica;` در یک تراکنش).
6. ولیدیشن: تعداد ردیف جدول‌ها، `/api/v1/stats`، یک walkthrough واقعی (ورود، جزوه، خرید آزمایشی).
7. کل مجموعه تست روی PostgreSQL (job جدید CI) + drill بازیابی `pg_dump`/`pg_restore` با RTO/RPO اندازه‌گیری‌شده.
8. rollback: ایمیج/متغیر قبلی روی همان volume SQLite؛ تا وقتی مهاجرت پذیرفته نشده نوشتن روی PG ممنوع.

**محدودیت صادقانه:** rehearsal فعلی خود اپ را روی PostgreSQL اجرا نمی‌کند (کلاینت Prisma باید برای provider جدید تولید شود)؛ آن قدم بخشی از W3 است.

## 11. Load test (P57)

ابزار: `scripts/load-test.ts` (فقط Bun، بدون وابستگی). هر مسیر جدا اندازه‌گیری می‌شود: `--concurrency` کارگر هم‌زمان به مدت `--duration` ثانیه، سپس p50/p95/p99، نرخ خطا و توزیع status.

```bash
# ۱) یک کپی جدا بسازید تا dev server و .next ریپو دست نخورند (نمونهٔ کامل در P57)
#    rsync به /tmp + node_modules با hardlink
# ۲) دیتابیس seedشدهٔ موقت:
DATABASE_URL=file:/tmp/load.db bunx prisma db push --skip-generate --accept-data-loss
DATABASE_URL=file:/tmp/load.db AUTH_SECRET=... UPLOADS_DIR=/tmp/load-uploads bun prisma/seed.ts
# ۳) build و اجرا در همان کپی:
DATABASE_URL=file:/tmp/load.db AUTH_SECRET=... bun run build
DATABASE_URL=file:/tmp/load.db AUTH_SECRET=... PORT=3100 HOSTNAME=127.0.0.1 bun .next/standalone/server.js &
# ۴) بار:
bun scripts/load-test.ts --base-url http://127.0.0.1:3100 \
  --path /api/v1/health --path /api/v1/stats --path /api/v1/pamphlets \
  --concurrency 20 --duration 10 --json load-result.json
```

هر درخواست `X-Forwarded-For` مخصوص خودش را دارد تا گارد لبه (۶۰۰/۱۰s به ازای هر IP) سنجش را سقف نزند؛ این تست را روی استقرار عمومی اجرا نکنید.

**مبنای ثبت‌شده (2026-12-17، این لپ‌تاپ، build پروداکشن، ۲۰ هم‌زمان، ۱۰ ثانیه):**

| مسیر | req/s | p50 | p95 | p99 | خطا |
|---|---|---|---|---|---|
| `GET /api/v1/health` | 120 | 153ms | 294ms | 359ms | 0 |
| `GET /api/v1/stats` | 104 | 182ms | 317ms | 420ms | 0 |
| `GET /api/v1/pamphlets` | 85 | 216ms | 344ms | 486ms | 0 |

این اعداد فقط مبنای رگرسیون‌اند، نه ظرفیت VPS؛ قبل از G1 روی سرور واقعی تکرار می‌شوند (`PR-9.4`). بدون خطا زیر بار ۲۰ خوانندهٔ هم‌زمان.
