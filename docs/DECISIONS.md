# 📋 DECISIONS.md — فهرست تصمیم‌های فنی مُنت‌آموز (v2)

> این سند **فهرست** تمام تصمیم‌های فنی پذیرفته‌شده است. دلیل کامل هر تصمیم در [docs/adr/](adr/) آمده است.
>
> **نسخهٔ v1 (2026-06-19) این سند** — که پشتهٔ آرزویی FastAPI/PostgreSQL/MinIO را ثبت می‌کرد — در [docs/archive/2026-10-pre-reconciliation/DECISIONS.md](archive/2026-10-pre-reconciliation/DECISIONS.md) آرشیو شده است. آن نسخه برنامهٔ پیش از پیاده‌سازی بود؛ این نسخه (v2) **واقعیت پیاده‌شده + مهاجرت‌های برنامه‌ریزی‌شده** را منعکس می‌کند.

---

## فهرست ADRها

| # | تصمیم | وضعیت | فایل |
|---|---|---|---|
| 0001 | Next.js 16 به‌جای FastAPI | ✅ ACCEPTED | [adr/0001-use-nextjs-instead-of-fastapi.md](adr/0001-use-nextjs-instead-of-fastapi.md) |
| 0002 | SQLite برای توسعه، PostgreSQL برای پروداکشن | ✅ ACCEPTED — مهاجرت PostgreSQL اجرا نشده؛ ترتیب در ADR-0015 (SQLite در اولین استقرار، PostgreSQL پیش از پرداخت واقعی) | [adr/0002-sqlite-mvp-postgres-production.md](adr/0002-sqlite-mvp-postgres-production.md) |
| 0003 | Prisma 6 به‌عنوان ORM | ✅ ACCEPTED | [adr/0003-prisma-orm.md](adr/0003-prisma-orm.md) |
| 0004 | نشست کوکی HMAC به‌جای JWT | ✅ ACCEPTED — مهاجرت به JWT بازنشسته شد (ADR-0017)؛ قرارداد token اپ موبایل در PL-03 | [adr/0004-hmac-cookie-sessions.md](adr/0004-hmac-cookie-sessions.md) |
| 0005 | درگاه پرداخت نمایشی (mock) تا e-namad | ✅ ACCEPTED — زرین‌پال اجرا نشده؛ در انتظار تصمیم (ADR-0014) | [adr/0005-mock-payment-gateway.md](adr/0005-mock-payment-gateway.md) |
| 0006 | کلاس زنده: چت + تخته (بدون WebRTC فعلاً) | ✅ ACCEPTED — WebRTC اجرا نشده؛ در انتظار تصمیم (ADR-0014) | [adr/0006-chat-whiteboard-classroom.md](adr/0006-chat-whiteboard-classroom.md) |
| 0007 | محتوای جزوه: Markdown در دیتابیس (تا MinIO) | ✅ ACCEPTED — MinIO برای MVP بازنشسته شد (ADR-0017؛ پیوست‌ها با ADR-0012 روی فایل‌سیستم) | [adr/0007-markdown-in-db.md](adr/0007-markdown-in-db.md) |
| 0008 | GitHub Flow + Conventional Commits (بازنگری از GitFlow) | ✅ ACCEPTED — اعمال در P2 | [adr/0008-gitflow-going-forward.md](adr/0008-gitflow-going-forward.md) |
| 0009 | تست: Vitest (واحد + یکپارچگی سبک) + E2E | ✅ ACCEPTED — E2E اجرا شد (P8) | [adr/0009-testing-strategy.md](adr/0009-testing-strategy.md) |
| 0010 | CI: node_modules به‌صورت release artifact (تحریم خروجی رانرها) | ✅ ACCEPTED — بازگشت پس از ۷ اجرای پایدار | [adr/0010-ci-install-reliability.md](adr/0010-ci-install-reliability.md) |
| 0011 | تغییر نام پروژه به «مُنت‌آموز / MontAmooz» | ✅ ACCEPTED | [adr/0011-project-rename-to-montamooz.md](adr/0011-project-rename-to-montamooz.md) |
| 0012 | پیوست‌های PDF/Word برای جزوه‌ها (supersedes ADR-0007) | ✅ ACCEPTED | [adr/0012-pamphlet-attachments.md](adr/0012-pamphlet-attachments.md) |
| 0013 | سیاست هویت Contributor و web-flow (هویت مرجع + allowlist + mailmap) | ⛔ SUPERSEDED by 0022 | [adr/0013-contributor-identity-and-web-flow-policy.md](adr/0013-contributor-identity-and-web-flow-policy.md) |
| 0014 | قرارداد شماره‌گذاری مراحل (ادامهٔ ترتیبی سری Pn؛ ثبت واگرایی planned-vs-executed) | ✅ ACCEPTED | [adr/0014-stage-numbering-convention.md](adr/0014-stage-numbering-convention.md) |
| 0015 | ترتیب پایگاه‌دادهٔ پروداکشن: SQLite در اولین استقرار، اجرای PostgreSQL پیش از پرداخت واقعی | ✅ ACCEPTED | [adr/0015-production-database-sequencing.md](adr/0015-production-database-sequencing.md) |
| 0016 | OCR ناهمگام: worker اختصاصی (SQLite مشترک، lease token) + اعمال پیش‌نویس فقط با تأیید انسان | ✅ ACCEPTED | [adr/0016-ocr-async-worker-and-draft-apply.md](adr/0016-ocr-async-worker-and-draft-apply.md) |
| 0017 | سرنوشت MinIO/JWT/Sentry: بازنشستگی MinIO و JWT، تعویق Sentry | ✅ ACCEPTED | [adr/0017-retire-minio-jwt-defer-sentry.md](adr/0017-retire-minio-jwt-defer-sentry.md) |
| 0018 | معناشناسی نسخهٔ تأییدشده: ستون تأیید روی نسخه + helper مشترک خواندن (PL-01) | ✅ ACCEPTED — پیاده‌سازی: PL-05/PL-07 | [adr/0018-approved-version-semantics.md](adr/0018-approved-version-semantics.md) |
| 0019 | کتابخانهٔ شخصی: مدل `LibraryEntry` با حذف سخت + helper دسترسی مشترک (PL-02) | ✅ ACCEPTED — پیاده‌سازی: PL-05 | [adr/0019-library-model-and-access.md](adr/0019-library-model-and-access.md) |
| 0020 | راهبرد موبایل: PWA برای iOS/دسکتاپ، اپ Android به‌صورت TWA روی همان PWA | ✅ ACCEPTED — اسکلت: PL-15 | [adr/0020-mobile-strategy.md](adr/0020-mobile-strategy.md) |
| 0021 | مقاطع تحصیلی: ابتدایی، متوسطه، دانشگاهی + نگاشت پایه به مقطع | ✅ ACCEPTED — پیاده‌سازی: P77 | [adr/0021-education-stages.md](adr/0021-education-stages.md) |
| 0022 | سیاست هویت Contributor: denylist فقط برای هویت‌های هوش مصنوعی (supersedes 0013) | ✅ ACCEPTED — پیاده‌سازی: P85 | [adr/0022-contributor-identity-ai-only-denylist.md](adr/0022-contributor-identity-ai-only-denylist.md) |
| 0023 | موتور جزوه: قالب روی نسخه (`markdown` پیش‌فرض)، رندر/کامپایل سمت سرور برای LaTeX/Typst/HTML، خروجی PDF/HTML درخواستی (supersedes بخش Markdown-only ADR-0007) | ✅ ACCEPTED — پیاده‌سازی: `P93.x`؛ **دکمهٔ خروجی HTML رابط بازنشسته شد by 0028** (خروجی HTML از رابط حذف؛ قابلیت سمت سرور می‌ماند) | [adr/0023-pamphlet-engine-formats.md](adr/0023-pamphlet-engine-formats.md) |
| 0024 | قرارداد «موجود نیست»: `GET /auth/me` ناشناس → ۲۰۰ `{ user: null }`؛ `GET /library/:id` قابل‌خواندن بدون مدخل → ۲۰۰ `{ entry: null }`؛ بقیهٔ مسیرهای محافظت‌شده ۴۰۱ | ✅ ACCEPTED — پیاده‌سازی: `P92.2`، `P92.3` | [adr/0024-absent-resource-200-null-contract.md](adr/0024-absent-resource-200-null-contract.md) |
| 0025 | پایش درون‌پروسه: لاگ JSON درخواست‌های API با request-id/status/duration (بدون PII) + endpoint `/api/v1/metrics` (uptime، شمارنده‌ها/5xx، تأخیر، صف OCR؛ تحت گارد P52؛ بدون Prometheus/Sentry فعلی) | ✅ ACCEPTED — پیاده‌سازی: `P95`، `P96` | [adr/0025-observability-request-log-and-metrics.md](adr/0025-observability-request-log-and-metrics.md) |
| 0026 | «نمی‌دانم — جامعه تصمیم بگیرد» در سه فیلد دسته‌بندی جزوه (nullable) + بازخورد بعد از خواندن با شاهد مطالعه و پیشنهاد به نویسنده با مهلت خودکار (P99) | ✅ ACCEPTED — پیاده‌سازی: `P99`؛ **قاعدهٔ «پیشنهاد + مهلت خودکار» به پذیرش پیشنهاد اصلاح گسترش یافت by 0028** | [adr/0026-community-feedback-unknowns.md](adr/0026-community-feedback-unknowns.md) |
| 0027 | سطوح خطا: صفحات ویژهٔ App Router داخل پوستهٔ واقعی، گیت‌های ۴۰۱/۴۰۳/۴۰۴ در SPA و `ErrorBox` وضعیت‌محور با تفکیک آفلاین/شبکه (P100) | ✅ ACCEPTED — پیاده‌سازی: `P100` | [adr/0027-error-surfaces-contract.md](adr/0027-error-surfaces-contract.md) |
| 0028 | بازطراحی سرویس جزوه: قفسهٔ مبحث، دو دروازهٔ مشارکت، واژه‌های فارسی، دریافت PDF، بازچینی صفحهٔ جزوه، کارت نسخه، گیت واقعی نه (P102؛ انتخاب‌های مالک از `/lab`) | ✅ ACCEPTED — پیاده‌سازی: `P104.x`/`P105.x` | [adr/0028-pamphlet-service-redesign.md](adr/0028-pamphlet-service-redesign.md) |

---

## اصول ده‌گانهٔ پروژه (از README چشم‌انداز — پابرجا)

1. **آزادی و دسترسی برابر** — هر دانش‌آموزی، فارغ از شهر و هزینه، به بهترین محتوا برسد.
2. **شفافیت** — تاریخچهٔ نسخه‌ها و فرایند داوری برای همه قابل مشاهده است.
3. **احترام به مالکیت فکری** — نام مؤلف همیشه کنار اثرش می‌ماند (CC BY-SA 4.0).
4. **جامعه‌محوری** — بهترین محتوا از دل مشارکت جمعی بیرون می‌آید.
5. **هستهٔ رایگان برای همیشه** — درآمد از خدمات (کلاس/دوره/اشتراک سازمانی)، نه از قفل محتوا.
6. **فارسی‌اول** — RTL پیش‌فرض است، نه افزودهٔ بعدی.
7. **الهام از گیت، اسکن گیت‌هاب نیست** — الگوهای آشنای همکاری، با فرانت‌اند کاملاً سفارشی.
8. **احترام به وزارت آموزش‌وپرورش** — پلتفرم مکمل کتاب رسمی است، نه رقیب آن.
9. **کیفیت از راه داوری جمعی** — رتبه‌بندی و بازبینی عمومی، نه کمیتهٔ متمرکز.
10. **شفافیت فنی** — هر انحراف از برنامهٔ اولیه با ADR مستند می‌شود، نه پنهان.

---

## چگونه یک تصمیم را تغییر دهیم؟

1. به‌جای ویرایش خاموش، **ADR جدید** بنویسید (قالب: Context / Decision / Consequences / Migration plan) و قبلی را `SUPERSEDED by NNNN` کنید.
2. برای بحث، گروه تلگرام (فعلاً) و Discussions گیت‌هاب (پس از P2).
3. بنیان‌گذار تأیید نهایی را می‌دهد؛ سند DECISIONS.md به‌روز می‌شود.

## زمان‌بندی بازنگری

- پس از هر فاز بزرگ (P3، P4، …)
- هنگام کشف محدودیت فنی جدی
- به درخواست هر همکار
