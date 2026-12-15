# ADR-0016 — OCR ناهمگام: worker اختصاصی و اعمال پیش‌نویس با تأیید انسان

- Status: ACCEPTED
- Date: 2026-12-15
- مرتبط: ADR-0002، ADR-0003، ADR-0009، ADR-0010، ADR-0012، ADR-0015
- مرجع طراحی: `docs/research/p31-ocr-pipeline-design.md` (§12 پیش‌نویس)؛ پیاده‌سازی: `P31.1`–`P31.9` و `P38`

> این ADR تصمیم را **همان‌طور که پیاده‌سازی شده** ثبت می‌کند. هر جا پیش‌نویس طراحی با کد متفاوت باشد، کد مرجع است و واگرایی‌ها در §۵ تصمیم آمده‌اند.

## Context

معلم‌ها فایل‌های اسکن‌شدهٔ PDF و Word دارند. پلتفرم آن‌ها را به‌عنوان `PamphletAttachment` ذخیره می‌کند (ADR-0012) و متن قابل جست‌وجو را تا حد امکان استخراج می‌کند، اما تولید Markdown + LaTeX قابل انتشار به موتور OCR/LaTeX نیاز دارد که انتخابش تسک جداگانهٔ `P30` است. مستقل از مدل، برنامه به جایی برای اجرای کار طولانی و خطاپذیر و راهی امن برای تبدیل خروجی مدل به `PamphletVersion` نیاز دارد.

محدودیت‌ها: یک پروسهٔ Next.js، Prisma 6 + SQLite (ADR-0003؛ ترتیب استقرار در ADR-0015)، بدون Redis/Kafka/MinIO، storage دیسک محلی با URL امضاشده (ADR-0012)، نشست کوکی HMAC (ADR-0004)، یک سرویس جانبی تا امروز (classroom socket.io روی همین الگو)، `prisma db push` با artifact مربوط به node_modules در CI (ADR-0010)، و `PamphletVersion` به‌عنوان تاریخچهٔ append-only.

## Decision

OCR در یک worker اختصاصی اجرا می‌شود و خروجی آن فقط پیش‌نویس است؛ انتشار فقط با apply صریح نویسنده انجام می‌شود.

### ۱. اجرا: worker اختصاصی با SQLite مشترک

- منطق job در `src/lib/ocr/worker/` است و `mini-services/ocr-worker/` فقط پوستهٔ پروسه است (config، loop، health، shutdown). worker در Compose سرویس `ocr-worker` است، از stage `worker` همان Dockerfile ساخته می‌شود، entrypoint آن override شده و volumeهای `app_db`/`app_uploads` را با اپ شریک است. `DATABASE_URL=file:/app/data/montamooz.db?connection_limit=1` است تا `busy_timeout` روی همان اتصال نوشتن اعمال شود. readiness روی `:3004/health` (بدون پورت عمومی)، `depends_on: app healthy` و `stop_grace_period: 40s`.
- Claim اتمیک است: `findFirst` فقط کاندید می‌خواند و `updateMany` با `where { id, status: QUEUED, nextAttemptAt <= now }` برنده را تعیین می‌کند؛ `attempts` همان‌جا یک واحد زیاد می‌شود، پس مرگ worker هم یک تلاش را مصرف می‌کند.
- Fencing: هر claim یک `leaseToken` تازه (`crypto.randomUUID()`) می‌گیرد؛ هر نوشتن worker در `where` توکن را دارد یا اولین statement تراکنشش یک update فنس‌شده است (page upsert، progress، assembly، finish، release). تطابق صفر → `LeaseLostError` و توقف بدون نوشتن بیشتر. توکن بین claimها هرگز بازاستفاده نمی‌شود.
- Heartbeat هر ۲۰ ثانیه lease ۹۰ ثانیه‌ای را تمدید می‌کند؛ از دست رفتن lease کار جاری را abort می‌کند.
- Sweeper در تیک‌های بیکار: jobهای `RUNNING` با lease منقضی را فقط اگر همان token/expiry مشاهده‌شده هنوز جاری باشد CAS می‌کند → requeue با تأخیر ۳۰ ثانیه یا `FAILED` با `WORKER_LOST` پس از `maxAttempts`.
- Retry: خطای retryable موتور با backoff `30s · 2^(attempts-1)` تا سقف ۱۰ دقیقه، `maxAttempts=3`. Requeue در یک تراکنش با گاردهای active-job/draft انجام می‌شود تا draft ویرایش‌شده یا APPLIED بازنویسی نشود.
- Shutdown: `SIGINT`/`SIGTERM` → توقف claim، پایان صفحهٔ جاری، release فنس‌شده (`QUEUED` یا `CANCELLED` در صورت درخواست لغو) و بستن DB؛ `OCR_SHUTDOWN_GRACE_MS` (۳۰ ثانیه) سقف سخت دارد.
- هم‌نویسی SQLite: WAL ماندگار + `synchronous=NORMAL` + `busy_timeout=5000` روی هر اتصال؛ تراکنش‌های کوتاه و بدون فراخوانی موتور داخل تراکنش.
- Retention در تیک‌های بیکار حداکثر ساعتی یک‌بار: uploadهای مصرف‌نشده بعد از ۲۴ ساعت، jobهای FAILED/CANCELLED بعد از ۳۰ روز، draftهای DISCARDED/بی‌فعالیت بعد از ۳۰/۹۰ روز همراه pages/draft و فایل منبع. draft APPLIED و job صاحبش هرگز حذف نمی‌شوند.

### ۲. مدل پیش‌نویس: OCR منتشر نمی‌کند

خروجی هر job یک `OcrDraft` خصوصی است: `OcrPage.blocks` واقعیت تغییرناپذیر موتور است و تصمیم پذیرش/رد در `OcrDraft.pageState` نگه داشته می‌شود. PATCH با CAS روی `(status DRAFT, revision)` و `expectedRevision` ذخیره می‌شود (409 `REVISION_CONFLICT`). Assembly در همان تراکنشی که وضعیت نهایی job را می‌نویسد CAS روی `(DRAFT, revision 0)` است؛ پس draft ویرایش‌شده یا اعمال‌شده هرگز با worker بازنویسی نمی‌شود و `progress=100` فقط با commit assembly نوشته می‌شود.

Apply تنها مسیری است که محتوای OCR را وارد جزوه می‌کند و فقط نویسنده (درخواست‌دهندهٔ job) می‌تواند آن را صدا بزند؛ admin فقط‌خواندنی است. Pre-checkهای بیرون تراکنش: `confirm: true`، `acknowledgedWarnings` وقتی warning هست، markdown حداقل ۳۰ نویسه، خلاصه ≤۲۰۰، آماده‌بودن draft و rate limit ۱۰/ساعت. سپس یک تراکنش تعاملی:

1. CAS اول: `updateMany where { id, status: DRAFT, revision: expectedRevision }` → `APPLIED` + `revision+1` + `approvedById/approvedAt`. شکست → 409 `ALREADY_APPLIED` یا `REVISION_CONFLICT`.
2. Re-read معتبر base در همان تراکنش: آخرین `PamphletVersion` جزوه؛ اگر با `baseVersionNumber` یکی نیست → 409 `STALE_BASE` با `latestVersionId/latestVersionNumber`. base هنگام ساخت job snapshot می‌شود و کلاینت نمی‌تواند آن را انتخاب کند؛ auto-merge و auto-rebase وجود ندارد.
3. ساخت `PamphletVersion` با `versionNumber = base + 1`، `content = draft.markdown`، `changeSummary` و `createdById` + به‌روزرسانی `Pamphlet.updatedAt` + `Contribution` با همان فرمول مسیر versions + ثبت `appliedVersionId/appliedVersionNumber` روی draft.

چون اولین statement تراکنش یک نوشتن است، SQLite قفل نویسندهٔ واحد را می‌گیرد و بین re-read و create نسخهٔ دیگری ساخته نمی‌شود. `P2002` روی `@@unique([pamphletId, versionNumber])` → 409 `VERSION_CONFLICT` و هرگز موفق حساب نمی‌شود. فقط `P2034`/`SQLITE_BUSY` (busy/deadlock) با تعداد محدود retry می‌شوند و پس از آن 503 `DB_BUSY` با `Retry-After` برمی‌گردد. Discard هم CAS روی `(DRAFT)` → `DISCARDED` است.

### ۳. Schema

هر چهار مدل `OcrJob`، `OcrPage`، `OcrDraft` و `OcrUpload` به‌همراه back-relationهای additive در یک PR واحد (`P31.1`) وارد شدند؛ `db push` و بازسازی artifact مربوط به CI (ADR-0010) همان یک‌بار انجام شد و فازهای بعدی schema را دست نزدند. `OcrDraft` یک ردیف یکتا per job دارد (`jobId @unique`) و provenance با ID ساده نگه داشته می‌شود (بدون FK به `PamphletVersion`).

### ۴. گزینه‌های بررسی‌شده و رد‌شده

- **In-process job در سرور Next:** با هر deploy/restart از بین می‌رود، با سرویس‌دهی درخواست رقابت می‌کند، lease پایدار ندارد و contention SQLite را پنهان می‌کند. رد شد.
- **صف خارجی (Redis/BullMQ یا Kafka):** زیرساخت جدیدی است که پروژه عامدانه تا PostgreSQL/چند-host ندارد (ADR-0012/0015)؛ در این مقیاس امکانات کتابخانه ارزش عملیاتی اضافه را توجیه نمی‌کند. وقتی استقرار به PostgreSQL و بیش از یک host رسید، می‌تواند جایگزین حلقهٔ claim شود. فعلاً رد شد.
- **انتشار مستقیم (auto-apply پس از پایان job):** خطای مدل بدون بازبینی به دانش‌آموز می‌رسد و چون `PamphletVersion` snapshot کامل است، اعمال یک پیش‌نویس قدیمی می‌تواند ویرایش‌های جدیدتر را بی‌صدا برگرداند. رد شد.

### ۵. واگرایی‌ها نسبت به پیش‌نویس طراحی (§12)

این ADR کد را ثبت می‌کند؛ موارد زیر در پیش‌نویس متفاوت بود:

- نام فایل: پیش‌نویس `0016-ocr-worker-and-draft-apply.md` را پیشنهاد داده بود؛ فایل پذیرفته‌شده `0016-ocr-async-worker-and-draft-apply.md` است.
- مجوز apply: کد `draft.job.requestedById` (درخواست‌دهندهٔ job) را چک می‌کند و admin را فقط‌خواندنی نگه می‌دارد، نه یک lookup تازهٔ نویسندهٔ جزوه در لحظهٔ apply. چون ساخت job از قبل فقط برای نویسندهٔ جزوه مجاز است، در عمل همان نویسنده است.
- Base خالی: کد `baseVersionNumber ?? 0` را در نظر می‌گیرد، پس برای جزوهٔ بدون نسخه اولین نسخه (شماره ۱) اعمال می‌شود؛ sentinel `-1` پیش‌نویس آن را رد می‌کرد.
- Retention: در کد هیچ ردیف APPLIED (draft یا job) حذف نمی‌شود و پاک‌سازی اختیاری `blocks` بعد از ۹۰ روز پیاده نشده است (`OCR_RETENTION_DAYS.appliedBlocks` فعلاً مصرف‌کننده ندارد)؛ یعنی دادهٔ APPLIED فعلاً نامحدود نگه داشته می‌شود.

## Rationale

- **Worker جداگانه:** job در SQLite دوام دارد، restart/deploy آن را نمی‌کشد، از request path جدا است و همان الگوی سرویس جانبی موجود (classroom) را ادامه می‌دهد؛ بدون وابستگی جدید.
- **Lease token به‌جای قفل ساده:** با یک worker کند یا دو worker هم‌زمان فقط دارندهٔ token می‌نویسد؛ sweeper هم فقط زمانی مداخله می‌کند که همان lease مشاهده‌شده هنوز جاری باشد.
- **پیش‌نویس به‌جای انتشار:** انسان آخرین پاس است، دقت بر سرعت اولویت دارد، تاریخچهٔ نسخه‌ها audit trail می‌ماند و `STALE_BASE` جلوی برگشت بی‌صدای ویرایش‌ها را می‌گیرد.
- **CAS + تراکنش:** double-click یا worker/ویرایشگر هم‌زمان دقیقاً یک برنده دارد؛ قفل نویسندهٔ SQLite در همان تراکنش تضمین می‌کند re-read معتبر است.
- **یک PR schema:** با artifact CI (ADR-0010) هر تغییر schema پرهزینه است؛ یک‌بار پرداخت بهتر از churn فازی است.

## Consequences

(+) کار OCR هرگز درخواست‌های HTTP را بلاک نمی‌کند؛ jobها از deploy/restart جان سالم به در می‌برند؛ پیشرفت و خطا در یک جا قابل مشاهده است.
(+) هیچ زیرساخت یا dependency جدیدی لازم نیست؛ worker با همان image و volumeهای اپ کار می‌کند.
(+) انسان همیشه آخرین قدم قبل از انتشار است؛ از draft تا version provenance وجود دارد و APPLIED برای همیشه قابل ردیابی است.

(−) یک پروسهٔ اضافه برای deploy/healthcheck/monitoring: worker باید همراه اپ مستقر شود و بدون آن jobها `QUEUED` می‌مانند.
(−) محدودیت تک‌نویسندهٔ SQLite: WAL، `busy_timeout`، تراکنش‌های کوتاه و `connection_limit=1` لازم است؛ در بار بالا `SQLITE_BUSY` و صف ممکن است.
(−) زمان بازبین گلوگاه واقعی است؛ دقت مدل با هشدار و بررسی انسانی مدیریت می‌شود، نه با تضمین.
(−) دادهٔ OCR ممکن است PII داشته باشد؛ retention و حذف فایل منبع باید اجرا شود (reconciliation فایل‌های یتیم انجام نمی‌شود).
(−) worker نباید کد route را وارد bundle خود کند؛ مرز `src/lib/ocr/worker` و `mini-services` باید حفظ شود.

## Migration plan

- Schema additive در `P31.1` انجام شد: چهار مدل + back-relationها → `db push` + بازسازی artifact (`v0.3.0-deps`، ADR-0010).
- فازهای `P31.2`–`P31.9` به ترتیب: job API → worker + fake engine → preprocessing/HTTP adapter → review API → review UI → upload/integration → worker service/real engine → evaluation harness؛ همه ادغام شدند.
- از این پس هیچ ADR قبلی بازنویسی نمی‌شود؛ تغییر آیندهٔ این تصمیم با ADR جدید و علامت `SUPERSEDED by NNNN` روی این سند انجام می‌شود.
- هنگام مهاجرت به PostgreSQL (ADR-0002/0015) و چند host، حلقهٔ claim می‌تواند با یک queue واقعی جایگزین شود بدون تغییر API، مدل draft یا معنای apply.
- اگر deploy بدون worker انجام شود، jobها فقط `QUEUED` می‌مانند؛ Compose سرویس را با اپ بالا می‌آورد (`depends_on: app healthy`).

## Review trigger

- PostgreSQL/چند host یا افزایش حجم صفحات که یک worker را گلوگاه کند.
- هر `SQLITE_BUSY` واقعی یا افت مقیاس در بتا (مرتبط با ADR-0015).
- درخواست بازبینی هم‌زمان چندنفره یا ویرایش مشارکتی draftها.
- نیاز به صف واقعی، چند worker یا cloud OCR API (که ADR جداگانه و تصمیم حریم خصوصی می‌خواهد).
- هر تغییر در سیاست retention یا پاک‌سازی دادهٔ APPLIED.
