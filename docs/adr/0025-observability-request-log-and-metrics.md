# ADR-0025 — پایش درون‌پروسه: لاگ درخواست‌های API و endpoint متریک‌های پایه

- Status: ACCEPTED
- Date: 2026-12-26
- مرتبط: `P95` (`PR-3.1`)، `P96` (`PR-3.2`)، `docs/plans/production-readiness.md` WS-3، `docs/DEPLOYMENT.md §6`، `docs/ARCHITECTURE.md §5`
- مرتبط با: ADR-0017 (تعویق Sentry)، ADR-0004 (نشست کوکی HMAC)، `src/proxy.ts` (گارد لبهٔ P52)

## Context

برنامهٔ production-readiness برای WS-3 دو آیتم P1 دارد:

- `PR-3.1`: «لاگ دسترسی/خطای درخواست‌ها با request-id و مدت زمان (بدون PII)» با معیار پذیرش «نمونهٔ خط JSON + تست».
- `PR-3.2`: «متریک‌های پایه (uptime، خطای 5xx، تأخیر، صف OCR) یا تصمیم بازنشستگی مستند» با معیار «ADR یا endpoint/metrics».

واقعیت استقرار: یک کانتینر Next.js 16 (`output: "standalone"`) روی یک VPS با SQLite و چند worker/سرویس جانبی (classroom، ocr-worker). ADR-0017 Sentry را تا دروازهٔ G1 معوق کرده و هیچ سرویس Prometheus/Grafana یا عامل جمع‌آوری لاگ مستقر نشده است.

برای `PR-3.1` چند مسیر ممکن بود:

1. **ویرایش ۱۰۳ فایل `route.ts`** و صدا زدن `after()` در هر کدام: پوشش کامل نداشت (۴۰۴/۴۰۳/۴۲۹ زودهنگام پروکسی و خطاهای مدیریت‌نشده را نمی‌دید) و سطح تماس بزرگی می‌ساخت.
2. **فقط `src/proxy.ts`**: وضعیت و مدت واقعی پاسخ route handler را نمی‌بیند (پروکسی قبل از اجرای handler تمام می‌شود).
3. **هوک مرکزی لایهٔ HTTP نود از `src/instrumentation.ts`**: Next 16 مستندات `instrumentation.ts` را برای کد سرور یک‌بار در `register()` (قبل از سرویس‌دهی درخواست‌ها) اجرا می‌کند؛ `proxy.ts` هم در همان لایه هدرها را مدیریت می‌کند. با پچ‌کردن یک‌بارهٔ رویداد `request` سرور HTTP نود، هر درخواست `/api/*` در زمان واقعی پایان پاسخ (status + duration) دیده می‌شود، بدون دست‌زدن به route handlerها.

برای `PR-3.2` هم سه گزینه بود: افزودن Prometheus/Sentry (نیازمند سرویس بیرونی و تصمیم مالک)، بازنشستگی کامل متریک‌ها (با اهداف G1/G3 ناسازگار است)، یا یک endpoint داخلی سبک که همان داده‌های پایه را از حافظهٔ همین پروسه و دیتابیس موجود می‌خواند.

## Decision

### ۱. لاگ دسترسی/خطای درخواست‌ها (`PR-3.1` / `P95`)

- **مکانیزم:** `src/instrumentation.ts` در `register()` (فقط `NEXT_RUNTIME === "nodejs"`) تابع `installHttpRequestLogging()` را یک‌بار نصب می‌کند. این تابع `http.Server.prototype.emit` را برای رویداد `request` می‌پوشاند و برای مسیرهای `/api/*` (هم‌راستا با matcher پروکسی) تا پایان پاسخ (`finish` یا قطع کلاینت `close` → status 499) زمان‌گیری می‌کند.
- **request-id:** هدر `x-request-id` روی همهٔ پاسخ‌های API (شامل ۴۰۳/۴۲۹ زودهنگام پروکسی و bypass سلامت) برگردانده می‌شود. مقدار ورودی سالم با الگوی `[A-Za-z0-9._-]{1,64}` (پس از trim) حفظ می‌شود؛ مقدار غایب یا نامعتبر با UUID جایگزین می‌شود. همان id روی `req.headers` نیز قرار می‌گیرد تا route handlerها و `onRequestError` آن را ببینند؛ `src/proxy.ts` هم آن را به بالا (`NextResponse.next({ request: { headers } })`) و به پاسخ می‌گذارد.
- **خط لاگ:** یک خط JSON در stdout/stderr با `event: "http.request"` و فقط این فیلدها: `requestId`، `method`، `path` (فقط pathname، بدون query/fragment)، `status`، `durationMs` (مدت واقعی، میلی‌ثانیه با یک رقم اعشار). سطح: `info` برای `<400`، `warn` برای `4xx`، `error` برای `5xx`. درخواست‌های غیر `/api/*` ثبت نمی‌شوند.
- **خطا:** `onRequestError` در همان `instrumentation.ts` رویداد `http.request_error` را با همان `requestId`، `routePath`/`routeType`/`routerKind`، `errorName` و پیام پاک‌سازی‌شده ثبت می‌کند. پیام آزاد خطا پیش از لاگ از query string، ایمیل، `Bearer …` و `key=value`های حساس پاک می‌شود؛ لاگر ساخت‌یافتهٔ موجود هم کلیدهای حساس را redact می‌کند.
- **بدون PII:** هیچ query string، بدنهٔ درخواست، کوکی، هدر `Authorization`، IP کلاینت، ایمیل یا token وارد خط لاگ نمی‌شود. ساختار فیلدها بسته است (نه شیء درخواست/هدر خام).
- **گارد P52:** `src/proxy.ts` دست‌نخورده مانده است؛ فقط هدر id اضافه شده و `/api/v1/health` همچنان تنها استثنای محدودیت نرخ لبه است.

### ۲. endpoint متریک‌های پایه (`PR-3.2` / `P96`)

- **مسیر:** `GET /api/v1/metrics` — بدون احراز هویت و بدون rate limit اختصاصی، هم‌راستا با `/api/v1/health`؛ ولی برخلاف health، **تحت گارد لبهٔ P52 (۶۰۰ درخواست در ۱۰ ثانیه به ازای هر IP) باقی می‌ماند** و هیچ سبک‌سازی‌ای در گارد انجام نشده است (پایش‌گر با فاصلهٔ چند ثانیه/دقیقه، بسیار کمتر از این سقف صدا می‌زند). هدر `Cache-Control: no-store`.
- **نمونهٔ پاسخ (۲۰۰):**

  ```json
  {
    "ok": true,
    "uptimeSec": 123,
    "requests": { "total": 42, "errors5xx": 1 },
    "latencyMs": { "count": 42, "sumMs": 1234.5, "avgMs": 29.4, "maxMs": 250.1 },
    "ocr": { "queued": 2, "running": 1, "active": 3 }
  }
  ```

- **معنا:** همهٔ اعداد از **آغاز پروسهٔ فعلی** هستند و با ری‌استارت صفر می‌شوند (در حافظهٔ پروسه، بدون PII). `requests.total` همهٔ درخواست‌های `/api/*` تمام‌شده، `requests.errors5xx` زیرمجموعهٔ `status >= 500`، `latencyMs` خلاصهٔ `count/sumMs/avgMs/maxMs` همان درخواست‌ها. `ocr.active = queued + running` از `OcrJob.status`های `QUEUED`/`RUNNING` در دیتابیس (یک `groupBy`). خطای دیتابیس → `503 { ok: false, db: "down" }` با لاگ `metrics.ocr_query_failed`، مثل health.
- **اشتراک state:** شمارنده‌ها روی `globalThis` با `Symbol.for("montamooz.metrics.v1")` نگه داشته می‌شوند تا باندل instrumentation و باندل route handler در همان پروسه یک state ببینند. هوک HTTP پس از هر پاسخ `recordRequestMetric(status, durationMs)` را صدا می‌زند.
- **بدون سرویس بیرونی:** در این مرحله Prometheus/Grafana و SDK مانیتورینگ خطا (Sentry) افزوده نمی‌شوند؛ تصمیم Sentry همچنان طبق ADR-0017 به G1 موکول است. متریک‌ها برای scrape محلی/داخلی و wrapper پایش آینده کافی‌اند.

### ۳. دامنه و محدودیت‌ها

- تک‌سرور/تک‌پروسه به‌ازای هر کانتینر app (همان فرض P52 و استقرار فعلی). با چند replica یا چند پروسه، شمارنده‌ها بین نمونه‌ها تقسیم می‌شوند و باید به یک جمع‌کننده/TSDB مهاجرت کرد (trigger بازنگری).
- متریک‌ها درصدک/هیستوگرام یا پنجرهٔ زمانی ندارند؛ خلاصهٔ `count/sum/avg/max` از آغاز پروسه است. برای p95 واقعی یا نرخ خطای بازه‌ای، ابزار بیرونی/لاگ‌کشی لازم است.
- لاگ‌ها فقط تا stdout/stderr می‌روند (چرخش/نگهداشت بر عهدهٔ Docker/میزبان است)؛ endpoint متریک‌ها uptime و صف OCR را از همین پروسه/دیتابیس می‌خواند.

## Rationale

- هوک مرکزی لایهٔ HTTP تنها جایی است که هم `status` نهایی و هم `duration` واقعی همهٔ مسیرهای API — از جمله پاسخ‌های زودهنگام پروکسی و ۴۰۴/۴۰۱/۵۰۰ — را بدون ویرایش انبوه route handlerها می‌بیند.
- `x-request-id` در دو لایه (هوک HTTP و پروکسی) تضمین می‌شود: حتی اگر پروکسی مستقیم/در تست صدا زده شود یا هوک در دسترس نباشد، قرارداد هدر برقرار است و route handlerها همان id را می‌بینند.
- یک endpoint کوچک درون‌پروسه، آیتم `PR-3.2` را بدون افزودن سرویس و سطح حملهٔ جدید (احراز هویت بیرونی/پورت جدید) می‌بندد و داده‌های واقعی (uptime، 5xx، تأخیر، عمق صف OCR) را برای پایش و تست فراهم می‌کند.
- نگه‌داشتن `/metrics` تحت گارد P52 از تبدیل آن به یک بردار سیلان بی‌هزینه جلوگیری می‌کند؛ health به‌عنوان probe داکر استثنا می‌ماند.

## Consequences

(+) هر درخواست API یک خط JSON قابل‌پردازش با request-id، status و duration دارد و خطاهای مدیریت‌نشده با همان id ثبت می‌شوند؛ هیچ PII عمدی وارد لاگ نمی‌شود.
(+) endpoint `/api/v1/metrics` بدون وابستگی جدید، uptime/شمارنده‌ها/5xx/تأخیر/عمق صف OCR را می‌دهد و در تست یکپارچگی پوشش دارد.
(+) سرویس‌های خارجی (Prometheus/Sentry) فعلاً وارد ایمیج/استک نمی‌شوند (هم‌راستا با ADR-0017).
(−) شمارنده‌ها با ری‌استارت پروسه صفر و در چند replica ناهماهنگ می‌شوند؛ فقط برای استقرار تک‌نمونه معتبرند.
(−) لاگ‌ها به stdout/stderr وابسته‌اند؛ پایش بیرونی uptime/هشدار هنوز `PR-3.4` است.
(−) پچ یک‌بارهٔ `http.Server.prototype.emit` وابسته به ثابت‌بودن این قرارداد در Next.js 16 است؛ ارتقای major باید با تست هوک بررسی شود.

## Migration plan

1. کد: `src/instrumentation.ts`، `src/lib/server/request-id.ts`، `request-log.ts`، `request-log-node.ts`، `metrics.ts`، `src/proxy.ts`، `src/app/api/v1/metrics/route.ts`.
2. تست: `tests/unit/request-log.test.ts`، `tests/unit/metrics.test.ts`، `tests/integration/request-log.test.ts`، `tests/integration/metrics.test.ts`.
3. مستندات: `docs/ARCHITECTURE.md §3/§5`، `docs/DEPLOYMENT.md §6.1/§6.2`، `docs/TESTING.md`، `docs/DECISIONS.md`، `docs/plans/production-readiness.md` WS-3، `PROJECT_STATUS.md`.

## Review trigger

- افزودن بیش از یک replica/پروسهٔ app یا نیاز به نرخ خطا/p95 در بازهٔ زمانی → مهاجرت به جمع‌آوری متریک بیرونی (Prometheus/OTel) یا تجمیع لاگ.
- فعال‌سازی Sentry یا سرویس پایش خطا در G1 (`PR-3.3`).
- تغییر major بعدی Next.js یا حذف/تغییر `instrumentation.ts`/`http.Server` hook.
