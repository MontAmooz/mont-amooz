# مُنت‌آموز — معماری فعلی (Architecture as Implemented)

> این سند **واقعیت کد** را توصیف می‌کند (تاریخ به‌روزرسانی: 2026-12-28 — `P100` و ADR-0027: سطوح خطا و `ErrorBox` وضعیت‌محور؛ `P101`: پوستهٔ پیکسلی نوتیفیکیشن؛ پیش‌تر `P99` و ADR-0026: «نمی‌دانم» و بازخورد جامعه؛ پیش‌تر `P95`/`P96` و ADR-0025: لاگ درخواست‌ها + متریک‌های پایه؛ پیش‌تر `P92.2`/`P92.3`/ADR-0024 و 2026-11-28 — تسک `P23`).
> پشتهٔ چشم‌انداز اولیه (FastAPI/PostgreSQL/MinIO/Redis/K8s) در [docs/archive/2026-10-pre-reconciliation/ARCHITECTURE.md](archive/2026-10-pre-reconciliation/ARCHITECTURE.md) آرشیو شده؛ انحراف‌ها و مسیر بازگشت به آن اهداف در [docs/adr/](adr/) مستند است.

## 1. نمای کلی سیستم

```
مرورگر (RTL SPA، hash routing)
   │
   ├─ HTTP ────────────► Next.js 16 (App Router، پورت 3000)
   │                       ├─ src/app/page.tsx  → شِل SPA + دیسپچ روت‌های #
   │                       └─ src/app/api/v1/* → REST API (سرور همان اپ)
   │                              └─ Prisma Client → SQLite (db/custom.db)
   │
   └─ WebSocket ──► Caddy گیت‌وی (پورت 81، اختیاری) ─► classroom-service
                     با ?XTransformPort=3003            (socket.io، پورت 3003)
                                                            └─ HMAC room ticket
```

- **یک اپ Next.js** هم فرانت‌اند را می‌سازد و هم API را (monolith متعمد).
- **دو مینی‌سرویس مستقل:** `mini-services/classroom-service` برای بلادرنگ (socket.io 4.8، بدون وابستگی به `src/`) و `mini-services/ocr-worker` (P31.8) برای پردازش ناهمگام OCR. worker همان volumeهای `app_db`/`app_uploads` را با اپ شریک است، jobها را با lease token از `OcrJob` برمی‌دارد (منطق در `src/lib/ocr/worker/`)، موتور OCR را از طریق `OCR_ENGINE_URL` صدا می‌زند (هیچ API ابری انتخاب نشده؛ میزبانی فعلاً لوکال است)، جاروی نگه‌داشت را ساعتی یک‌بار در تیک‌های بیکار اجرا می‌کند و readiness را روی `:3004/health` می‌دهد.
- **Caddy (اختیاری):** گیت‌وی پورت 81 با ترفند `?XTransformPort=<port>` برای عبور WebSocket از پروکسی.

## 2. جدول پشته

| لایه | فناوری | نسخه | یادداشت |
|---|---|---|---|
| فریم‌ورک | Next.js (App Router) | 16 | Turbopack در dev؛ `output: "standalone"` |
| UI | React + TypeScript | 19 / 5.x | SPA تک‌روت با hash routing (`#/pamphlet/{id}`) |
| استایل | Tailwind CSS | 4 | برند: #DD614C، گوشه‌های تیز، RTL-first؛ توکن‌ها در `globals.css` |
| ORM | Prisma | 6 | `db push` استفاده می‌شود، Migrate هنوز نه (ADR-0003) |
| دیتابیس | SQLite | — | فایل `db/custom.db`؛ PostgreSQL برای پروداکشن برنامه‌ریزی شده (ADR-0002) |
| احراز هویت | scrypt + HMAC-SHA256 | node:crypto | توکن امضاشده در کوکی httpOnly `ma_session`، ۷ روز (ADR-0004) |
| بلادرنگ | socket.io | 4.8 | چت + تختهٔ مشارکتی + presence؛ بلیت HMAC ۶ ساعته |
| کامپوننت | shadcn/ui (Radix) | — | با آستک برند سفارشی |
| ران‌تایم | bun / node | ≥1.3 / ≥20 | `bun run dev`، `bun prisma/seed.ts` |

## 3. نقشهٔ پوشه‌ها

```
src/
├── app/
│   ├── api/v1/            # REST API — auth, pamphlets, reviews, merge-requests,
│   │                      # attachments, comments, wallet, market, teachers, slots,
│   │                      # sessions, courses, lessons(video), exams, notifications,
│   │                      # interactive-lessons, learn, users, reports, admin, stats,
│   │                      # library, bookmarks (PL-05), metrics (P96)
│   ├── layout.tsx         # RTL، فونت وزیرمتن
│   ├── page.tsx           # شِل SPA + دیسپچ روت‌های hash
│   ├── not-found.tsx, unauthorized.tsx, forbidden.tsx, error.tsx, global-error.tsx  # سطوح خطای App Router (P100)
│   ├── lab/ + lab2/       # آزمایشگاه‌های طراحی (noindex؛ P99 و P100)
│   ├── toast-lab/         # گالری پوستهٔ نوتیفیکیشن (noindex؛ P101)
│   └── globals.css        # توکن‌های برند + حرکت نوتیفیکیشن (Tailwind v4)
├── components/errors/     # ErrorScreen/ErrorShell/GlobalErrorScreen مشترک (P100)
├── components/edu/        # ویوها (home, pamphlet-view, market, classroom, …)
│   ├── router.ts          # useHashRoute
│   ├── store.ts           # Zustand (نشست/احراز هویت)
│   └── hooks.ts           # useFetch، useDebounced
└── lib/
    ├── client.ts          # api<T>() — کلاینت متمرکز fetch
    ├── constants.ts       # GRADES, SUBJECTS, METHODS, … (تاکسونومی فارسی)
    ├── types.ts, format.ts, diff.ts
    ├── reading-position.ts, reader-cache.ts, reader-tools.ts  # PL-09/10/16: قرارداد موقعیت، کش نسخه‌آگاه، extension point
    └── server/            # فقط سمت سرور: auth.ts (scrypt، HMAC، کوکی، بلیت)، logger.ts، request-id.ts، request-log.ts، request-log-node.ts (P95)، metrics.ts (P96)
├── instrumentation.ts     # P95: register() هوک HTTP لاگ درخواست + onRequestError
├── proxy.ts               # P52: گارد سیلان درخواست (rate limit) روی /api/v1/*؛ P95: هدر/انتقال x-request-id
mini-services/classroom-service/index.ts   # socket.io :3003
mini-services/ocr-worker/index.ts          # OCR worker loop + :3004 health (P31.8)
prisma/schema.prisma (۳۸ مدل)  ·  prisma/seed.ts (دادهٔ نمایشی)
db/custom.db                                # دیتابیس واقعی توسعه
public/videos, public/courses               # دارایی‌های دوره‌های نمایشی
public/manifest.webmanifest, public/sw.js    # PWA (PL-14): manifest نصب‌شدنی + service worker شبکه‌اول
public/icons/                               # آیکون‌های PWA (ساخته‌شده از logo.svg با scripts/generate-icons.ts)
```

## 4. مدل داده (ERD)

```mermaid
erDiagram
    User ||--o{ Pamphlet : authors
    Pamphlet ||--o{ PamphletVersion : "has versions"
    Pamphlet ||--o{ Review : receives
    Pamphlet ||--o{ Contribution : attributes
    Review ||--o{ ReviewVote : voted
    Pamphlet ||--o{ MergeRequest : "fork → target"
    User ||--|| Wallet : owns
    Wallet ||--o{ Txn : records
    User ||--o{ TeacherSlot : offers
    TeacherSlot ||--o| ClassSession : books
    ClassSession ||--o{ SessionMessage : contains
    ClassSession ||--o{ SessionReview : reviewed
    User ||--o{ VideoCourse : publishes
    VideoCourse ||--o{ VideoLesson : contains
    User ||--o{ CourseEnrollment : buys
    CourseEnrollment ||--o{ LessonProgress : tracks
    User ||--o{ InteractiveLesson : authors
    InteractiveLesson ||--o{ InteractiveStep : "contains"
    User ||--o{ InteractiveLessonProgress : learns
    Pamphlet ||--o{ PamphletAttachment : "P9 attachments"
    PamphletVersion ||--o{ PamphletAttachment : "attached to"
    Pamphlet ||--o{ PamphletComment : "P19 Q&A"
    PamphletComment ||--o{ PamphletComment : replies
    User ||--o{ PasswordResetToken : "P10 resets"
    User ||--o{ Notification : "P11 receives"
    User ||--o{ Exam : "P12 teaches"
    Exam ||--o{ ExamQuestion : contains
    Exam ||--o{ ExamAttempt : attempts
    User ||--o{ ExamAttempt : "P14 takes"
    User ||--o{ Report : "P20 files"

    User { string id  string email  string passwordHash  string role }
    Pamphlet { string title  string stage  string grade  string subject  string method  string forkedFromId }
    PamphletVersion { int versionNumber  string content }
    Review { int rating  string comment }
    Wallet { int balance }
    Txn { string type  int amount  string status }
    TeacherSlot { int price  int durationMin  string status }
    ClassSession { string status  string code }
    VideoCourse { int priceToman  string cover }
    PamphletAttachment { string fileName  string contentType  int sizeBytes }
    PamphletComment { string body  string parentId }
    Report { string targetType  string targetId  string status }
    Notification { string type  datetime readAt }
    PasswordResetToken { string token  datetime expiresAt }
    Exam { string stage  string grade  string subject  int durationMinutes }
    ExamQuestion { string type  int points }
    ExamAttempt { string status  int score }
```

۳۰ مدل Prisma؛ محتوای جزوه **Markdown در دیتابیس** است (`PamphletVersion.content`) — ADR-0007 (محدودهٔ قالب‌ها و خروجی در ADR-0023 بازبینی شد). رندر Markdown در `src/components/edu/markdown-viewer.tsx` است و خط لولهٔ مشترک/allowlist در `src/lib/markdown-config.ts` + `src/lib/markdown.ts`: GFM (جدول، چک‌لیست، خط‌خورده)، پانویس، KaTeX، HTML درون متن sanitize‌شده (فقط http(s)/mailto، بدون script/frame/form/style) و بلوک کد رنگی با PrismLight در `src/components/edu/markdown-code.tsx` (زبان‌های allowlist، بلوک بزرگ‌تر از ۲۰k نویسه بدون هایلایت). سرور برای خروجی آینده از `renderMarkdownToSafeHtml` استفاده می‌کند (`P93.2`). پیش‌نمایش پیوست `text/markdown` در `/api/v1/attachments/[id]/html` از همین خط لوله با `src/lib/markdown-preview.ts` (سند مستقل RTL با استایل ثابت و سقف ۵۰۰k نویسه) استفاده می‌کند؛ `text/plain` همان `<pre>` و Word/PDF مسیر قبلی را دارند (`P93.3`). قالب محتوا روی **نسخهٔ جزوه** ذخیره می‌شود (`PamphletVersion.format`، پیش‌فرض `markdown`؛ `PAMPHLET_FORMATS = markdown|latex|typst|html` در `src/lib/constants.ts` — ADR-0023، `P93.4`). لایهٔ مشترک موتور در `src/lib/server/pamphlet-engine/index.ts` است (`resolveFormatInput`، `validateContent` با سقف ۲۰۰k نویسه، `renderSafeHtml`، `extractPlainText`، `exportFile`، `engineCapabilities`). APIهای ساخت/نسخه/جزئیات/تاریخچه/فورک `format` را می‌پذیرند یا برمی‌گردانند؛ تأیید MR با قالب متفاوت با خطای ۴۰۰ فارسی رد می‌شود. UI با `PamphletContent` قالب را dispatch می‌کند: Markdown با `MarkdownViewer`، HTML در `iframe sandbox=""` با `renderedHtml`، و LaTeX/Typst پیش‌نمایش PDF را از مسیر خروجی در iframe نشان می‌دهند. خروجی درخواستی در `GET /api/v1/pamphlets/[id]/export?target=pdf|html` ساخته می‌شود (`P93.5`): با `canReadPamphlet` (hidden → 404، پیش‌نویس فقط نویسنده/مدیر)، سقف ۱۰ خروجی در دقیقه برای هر کاربر/آی‌پی، `Cache-Control: private, no-store` و ۵۰۳ فارسی وقتی ابزار نصب نیست. موتور برای Markdown سند HTML امن مستقل (`renderMarkdownDocumentHtml`) و با Chromium/`playwright-core` فایل PDF می‌سازد (مهلت ۲۰ ثانیه، سقف ۲۰MB، مسیر اجرایی با `PAMPHLET_CHROMIUM_PATH` یا مسیرهای سیستم/Playwright؛ `PAMPHLET_ENGINE_DISABLE=pdf` خاموش‌کردن). صفحهٔ جزوه دکمه‌های «دانلود PDF»/«دانلود HTML» را در نوار اقدام‌ها دارد و دانلود موفق را فقط سمت دستگاه با برچسب نسخه ثبت می‌کند. قالب HTML (`P93.6`) با همان allowlist مشترک (`htmlSanitizeSchema` در `src/lib/markdown-config.ts`: افزودن article/main/header/footer/figure/figcaption/mark و حذف کامل style/iframe/object/embed/form/template/noscript) در سه جا پاک‌سازی می‌شود: نوشتن (ساخت جزوه/نسخهٔ جدید)، رندر (فیلد `renderedHtml` در جزئیات فقط برای HTML) و خروجی (`src/lib/server/pamphlet-engine/html.ts`). نمایش HTML در `iframe` با `sandbox=""`، `srcDoc` و `referrerPolicy="no-referrer"` است (بدون اسکریپت/فرم/دسترسی same-origin)؛ خروجی HTML سند مستقل پاک‌سازی‌شده با سربرگ عنوان/نویسنده/نسخه و خروجی PDF از همان مسیر Chromium است. قالب LaTeX (`P93.7`) فقط سند کامل (`\documentclass` + `\begin{document}`/`\end{document}`) را می‌پذیرد؛ ماکروهای فایل/پوسته (`\input`، `\include`، `\openin`، `\openout`، `\write18`، `\directlua` و مانند آن) و بسته‌های `shellesc`/`import`/`verbatimio` در ذخیره (`validateContent`) و پیش از کامپایل رد می‌شوند. `src/lib/server/pamphlet-engine/latex.ts` سند را با XeLaTeX در یک پوشهٔ موقت یکتا (`mkdtemp`)، بدون shell-escape (`-no-shell-escape`)، با محیط کمینه و `openin_any=p`/`openout_any=p` و `shell_escape=f`، مهلت ۲۰ ثانیه و سقف ۲۰ مگابایت کامپایل می‌کند و پوشه را همیشه پاک می‌کند؛ خطای کامپایل ۴۰۰ فارسی بدون مسیر سرور برمی‌گردد (`EngineCompileError`). خروجی LaTeX فقط PDF است؛ در خواننده، `PamphletContent` فایل PDF را از مسیر خروجی می‌گیرد و در iframe نشان می‌دهد. ایمیج Docker هنوز TeX Live و Chromium را نصب نمی‌کند (تا استقرار ابزارها، `PAMPHLET_ENGINE_DISABLE` قالب‌ها را خاموش نگه می‌دارد)؛ preflight نبود `xelatex` را هشدار می‌دهد. قالب Typst (`P93.8`) محتوای غیرخالی را می‌پذیرد؛ دستورات فایل/پوسته (`read`، `image`، `include`، `import`، `sys`، `bibliography`، `csv`، `json`، `toml`، `xml`، `yaml`، `cbor`) و `import "@preview/…"` رد می‌شوند. `src/lib/server/pamphlet-engine/typst.ts` سند را با `typst compile --root <tmpdir> --offline` در یک پوشهٔ موقت یکتا (`mkdtemp`) با مهلت ۲۰ ثانیه و سقف ۲۰ مگابایت کامپایل می‌کند و پوشه را همیشه پاک می‌کند؛ خطای کامپایل ۴۰۰ فارسی بدون مسیر سرور برمی‌گردد (`EngineCompileError`). خروجی Typst فقط PDF است؛ در خواننده، `PamphletContent` فایل PDF را از مسیر خروجی می‌گیرد و در iframe نشان می‌دهد. ایمیج Docker هنوز Typst/TeX Live و Chromium را نصب نمی‌کند (تا استقرار ابزارها، `PAMPHLET_ENGINE_DISABLE` قالب‌ها را خاموش نگه می‌دارد)؛ preflight نبود `typst` را هشدار می‌دهد. در `P93.9` نسخه/دیف/فورک/MR قالب-آگاه شدند: پاسخ دیف و جزئیات MR قالب نسخه‌ها را برمی‌گردانند (دیف خطی خام برای همهٔ قالب‌ها؛ مقایسهٔ بین‌قالبی روی متن ساده)، فورک قالب مبدأ را نگه می‌دارد و تأیید MR بین‌قالبی رد می‌شود؛ جستجوی جزوه‌ها از `extractPlainText` نسخهٔ تأییدشده استفاده می‌کند (کلمات داخل LaTeX/Typst/HTML پیدا می‌شوند و نام فرمان‌ها/صفت‌ها نه)؛ اعمال پیش‌نویس OCR قالب نسخهٔ پایه را می‌خواند، امتیاز مشارکت را روی متن ساده می‌سنجد و نسخهٔ اعمال‌شده را با `format: "markdown"` ثبت می‌کند. در `P93.10` رکورد دانلود خروجی‌های تولیدی (PDF/HTML) هم سمت دستگاه در `ma.pdf-downloaded.<pamphletId>` با کلیدهای `export:pdf`/`export:html` ثبت می‌شود (`exportDownloadId`، `recordPdfDownload`)؛ برچسب `pdfDownloadLabel`/`generatedDownloadLabel` نوع فایل، «نسخهٔ N»، زمان نسبی و در صورت عقب‌بودن، «نسخهٔ آنلاین M است» را نشان می‌دهد و هیچ‌گاه «آخرین نسخه» نمی‌گوید؛ `removePdfDownload` یک رکورد (و کلید با آخرین رکورد) و `clearPdfDownloads` همهٔ رکوردهای جزوه را حذف می‌کند و دکمه‌های حذف در صفحهٔ جزوه برای خروجی‌ها و پیوست‌ها هست. در `P93.11` پوشش E2E هر چهار قالب (`tests/e2e/pamphlet-formats.spec.ts`) اضافه شد؛ دکمه‌های دانلود نام دسترس‌پذیر دارند (و دکمهٔ HTML غیرفعال دلیل را در `title`/`aria-label` می‌گوید)، خطاهای خروجی و پیش‌نمایش با `role="alert"` اعلام می‌شوند (`Toaster` برای توست‌های destructive هم `role=alert` می‌دهد) و راهنمای معلمان و دانش‌آموزان رفتار قالب‌ها، برچسب نسخهٔ دانلود و حذف رکوردها را توضیح می‌دهند. در `P93.12` پرچم انتشار `PAMPHLET_ENGINE_DISABLE` پیاده شد: `disabledFormats`/`isFormatDisabled`/`formatDisabledError` قالب‌های وابسته به ابزار (LaTeX/Typst) را برای ساخت/نسخهٔ جدید/فورک با خطای ۴۰۰ فارسی می‌بندد، `engineCapabilities()` ظرفیت رندر/خروجی LaTeX و Typst را از ترکیب وجود ابزار و پرچم می‌سازد (خروجی → ۵۰۳) و `deploy-preflight` پرچم را گزارش می‌کند؛ seed دمو هم برای هر چهار قالب یک نمونهٔ `جزوهٔ نمونه — قالب ...` دارد. مدل‌های افزوده‌شده پس از نسخهٔ 0.2.0: پیوست‌ها (`PamphletAttachment` — P9، ADR-0012)، سخت‌سازی احراز هویت (`RateLimitAttempt` بدون رابطهٔ FK، `PasswordResetToken` — P10)، اعلان‌ها (`Notification` — P11)، آزمون‌ساز (`Exam`، `ExamQuestion`، `ExamAttempt` — P12/P14)، پرسش‌وپاسخ جزوه (`PamphletComment` — P19) و ابزار مدیریت (`Report` — P20). درس‌های تعاملی (P15) هم گام‌های Markdown/KaTeX دارند (`InteractiveStep.content`)؛ پیشرفت گام‌به‌گام در `InteractiveLessonProgress` ثبت می‌شود و پاسخ‌های صحیح فقط به نویسندهٔ درس برمی‌گردند.

## 5. API

- پیشوند: `/api/v1/*`
- نشست: کوکی httpOnly `ma_session` (توکن `base64url(payload).base64url(HMAC)`)
- خطا: `{ "error": "پیام فارسی" }` — کد ۴xx/۵xx مناسب
- صفحه‌بندی: `page` + `pageSize` (پیش‌فرض ۱۲، حداکثر ۴۸)
- سلامت (بدون احراز هویت): `GET /api/v1/health` → `{ ok, db, version, uptimeSec }` با ۲۰۰؛ در صورت خطای دیتابیس ۵۰۳ و `{ ok: false, db: "down" }`
- پرچم‌های عمومی کلاینت (بدون احراز هویت، P92.9): `GET /api/v1/config` → ۲۰۰ `{ demoCredentials: boolean }`؛ فقط وقتی `DEMO_CREDENTIALS=1` باشد `true` است (پیش‌فرض خاموش) و راهنمای «حساب نمونه برای تست» در دیالوگ ورود را کنترل می‌کند.
- کاوش نشست (ADR-0024): `GET /api/v1/auth/me` با نشست معتبر → ۲۰۰ `{ user: PublicUser }`؛ ناشناس/کوکی باطل/منقضی/معلق → ۲۰۰ `{ user: null }` (این مسیر ۴۰۱ نمی‌دهد). بقیهٔ مسیرهای محافظت‌شده بدون نشست همچنان ۴۰۱ می‌دهند.
- عضویت کتابخانه (ADR-0024): `GET /api/v1/library/:id` ناشناس → ۴۰۱؛ ابتدا `canReadPamphlet` اجرا می‌شود: جزوهٔ ناموجود یا غیرقابل‌خواندن → ۴۰۴؛ جزوهٔ قابل‌خواندن بدون مدخل → ۲۰۰ `{ entry: null }`؛ با مدخل → ۲۰۰ `{ entry }`. `DELETE` بدون تغییر idempotent است و `PATCH` برای مدخل ناموجود ۴۰۴ می‌دهد.
- قرارداد کامل v1/v2: [docs/archive/2026-10-pre-reconciliation/worklog-legacy.md](archive/2026-10-pre-reconciliation/worklog-legacy.md)
- لاگ درخواست‌های API (P95، `PR-3.1`): هر درخواست `/api/*` پس از پایان پاسخ یک خط JSON `http.request` با `requestId`، `method`، `path` (بدون query)، `status` و `durationMs` می‌دهد (`src/instrumentation.ts` → `src/lib/server/request-log-node.ts`؛ سطح `warn` برای 4xx و `error` برای 5xx). خطای مدیریت‌نشده با `onRequestError` به‌صورت `http.request_error` و همان `requestId` ثبت می‌شود؛ پیام آزاد خطا از query/email/Bearer/secret پاک می‌شود و هیچ body/cookie/Authorization/IP وارد لاگ نمی‌شود. پاسخ همهٔ مسیرهای API هدر `x-request-id` دارد: مقدار سالم ورودی (`[A-Za-z0-9._-]{1,64}`) حفظ و مقدار نامعتبر با UUID جایگزین می‌شود (هم در هوک HTTP و هم در `src/proxy.ts`؛ 403/429 زودهنگام لبه هم آن را برمی‌گردانند). جزئیات عملیاتی: `docs/DEPLOYMENT.md §6.1`؛ تصمیم: ADR-0025.
- متریک‌های پایه (P96، `PR-3.2`، ADR-0025): `GET /api/v1/metrics` بدون احراز هویت (مثل health) و با `Cache-Control: no-store`، تحت گارد لبهٔ P52 (بدون استثنای نرخ): `{ ok, uptimeSec, requests: { total, errors5xx }, latencyMs: { count, sumMs, avgMs, maxMs }, ocr: { queued, running, active } }`. شمارنده‌ها در حافظهٔ پروسه روی `globalThis` (`Symbol.for("montamooz.metrics.v1")`؛ `src/lib/server/metrics.ts`) از آغاز پروسه‌اند و هوک HTTP پس از هر پاسخ `recordRequestMetric` را صدا می‌زند؛ `ocr` از `OcrJob.status`های `QUEUED`/`RUNNING` با یک `groupBy` می‌آید (`active = queued + running`). خطای دیتابیس → `503 { ok: false, db: "down" }`. بدون PII؛ جزئیات `docs/DEPLOYMENT.md §6.2`.
- بازخورد جامعه (P99، ADR-0026): `subject/teachingMethod/difficulty` روی `Pamphlet` nullable هستند (`null` = «نمی‌دانم — جامعه تصمیم بگیرد»؛ برچسب از `src/lib/constants.ts`). رأی‌ها در `PamphletFeedback` (یکتای جزوه+کاربر+سؤال؛ `value` JSON؛ `evidence` شاهد مطالعه: ≥۳۰ثانیه یا ≥۱۵٪ اسکرول)؛ رأی ثبت‌شده همیشه قابل ویرایش است. `POST /api/v1/pamphlets/:id/feedback` رأی را upsert می‌کند (لاگین + قابل‌خواندن + سقف ۲۰ بازخورد تازه/۲۴ساعت). جمع‌بندی عمومی (فقط پس از ≥۳ رأی معتبر، یک‌خطی) و پاسخ‌های خودِ کاربر در همان `GET /api/v1/pamphlets/:id` می‌آید (`feedback`)؛ توزیع کامل + پیشنهادهای در انتظار فقط برای نویسنده/ادمین (`feedbackDistribution`، `feedbackSuggestions`). با ≥۱۰ رأی معتبر و اکثریت ≥۶۰٪ در تناقض با مقدار ثبت‌شده (یا فیلد null)، `PamphletSuggestion` (یک اسلات به‌ازای جزوه+فیلد) `PENDING` می‌شود و اعلان `FEEDBACK_SUGGESTION` برای نویسنده می‌رود؛ `POST .../feedback/resolve { field, accept }` (نویسنده/ادمین) تأیید می‌کند یا رد؛ ۱۴ روز سکوت با پیمایش تنبل (در GET جزوه و پس از هر رأی) خودکار اعمال می‌شود. فیلتر `awaitingCommunity=1` در `GET /api/v1/pamphlets` جزوه‌های دارای فیلد null را می‌دهد؛ مقدار `unknown` در فیلترهای سه‌گانه هم همان nullها را می‌گیرد. `User.feedbackCount` (عنوان «بازخوردگزار فعال» از ۲۵ بازخورد معتبر) در `toPublicUser` می‌آید.
- سطوح خطا (P100، ADR-0027): صفحات App Router (`not-found`/`unauthorized`/`forbidden`/`error`/`global-error`) و SPA (هش ناشناخته، گیت ۴۰۱ مسیرهای محافظت‌شده، `#/admin` غیرمدیر) از `ErrorScreen` داخل `ErrorShell` استفاده می‌کنند و پاسخ‌های API همچنان JSON با ۴۰۱/۴۰۳/۴۲۹/۵۰۳ می‌مانند. `ApiError(status, offline)` + `useFetch` (`errorStatus`/`errorOffline`) به `ErrorBox` وضعیت‌محور می‌رسند؛ `onUnauthorized` برای ۴۰۱ غیر از مسیرهای auth کاربر را خارج و دیالوگ ورود را با مسیر فعلی باز می‌کند (۴۰۱ دیررسِ epoch قدیمی نادیده گرفته می‌شود) و لینک‌های هش روی مسیرهای خطای غیرریشه به ریشهٔ اپ هدایت می‌شوند. `/lab2` گالری `noindex` حالت‌های تأییدشده است.
- پوستهٔ نوتیفیکیشن (P101): `Toast` در `src/components/ui/toast.tsx` کلاس `toast-px-tilt` (ورود/خروج پله‌ای)، نوار پیشرفت عمودی لبهٔ راست (`--toast-duration`، توقف با hover/focus) و دکمهٔ بستن بیرون‌زده با `aria-label="بستن نوتیفیکیشن"` دارد؛ `Toaster` نشانهٔ توقف Radix را در mount نوتیف تازه پاک می‌کند. گالری `noindex` در `/toast-lab`.

مقطع تحصیلی (`stage`: ابتدایی/متوسطه/دانشگاهی) روی محتوای پایه‌دار ذخیره می‌شود و از `grade` هم استخراج می‌شود (ADR-0021).

## 6. جریان احراز هویت

```
register/login → scrypt(salt:hash) در User.passwordHash
login موفق → توکن = b64url({uid, v: sessionVersion, iat, exp:+7d}) + "." + HMAC-SHA256(AUTH_SECRET) (v = نسخهٔ sessionVersion در زمان صدور؛ bump آن تمام توکن‌های قدیمی را باطل می‌کند)
→ کوکی ma_session (httpOnly, sameSite=lax, secure=false فعلاً)
هر request محافظت‌شده → verify امضا + exp → db.user.findUnique
```

Secret از `AUTH_SECRET` (`.env`) خوانده می‌شود؛ **بلیت‌های اتاق کلاس** هم با همین secret امضا می‌شوند (payload: uid, sid, role, name, exp:6h) و در `classroom-service` مستقلاً verify می‌شوند.

## 7. جریان کلاس زنده

```
REST (persist): رزرو اسلات → ClassSession(code) ← دانش‌آموز/معلم
بلیت: POST session → HMAC ticket → کلاینت
socket.io: io("/?XTransformPort=3003", { auth: { ticket } })
→ room:welcome {snapshot, members} | chat:relay→chat:new | board:stroke/clear/undo
```

بدون صدا/تصویر — WebRTC هنوز اجرا نشده (ADR-0006؛ «در P11» شماره‌گذاری برنامه‌ریزی‌شدهٔ قدیمی است — ADR-0014).

## 8. جریان پرداخت (نمایشی)

```
شارژ کیف پول → Txn(DEPOSIT, PENDING) → دیالوگ «پرداخت‌یار» (mock درگاه)
→ POST /wallet/deposit/verify → Txn(COMPLETED) → موجودی += مبلغ
```

زرین‌پال واقعی پس از e-namad — ADR-0005. کمیسیون پلتفرم ۲۰٪ / معلم ۸۰٪.

## 9. انحراف‌ها از نقشهٔ راه اصلی (و برنامهٔ بازگشت)

| موضوع | چشم‌انداز v1 | واقعیت فعلی | برنامه (ADR) |
|---|---|---|---|
| بک‌اند | FastAPI + SQLAlchemy | Next.js API Routes | — (ADR-0001) |
| دیتابیس | PostgreSQL 16 + FTS | SQLite + LIKE نرمال‌شده | در انتظار تصمیم اجرا/بازنشستگی (ADR-0002؛ ADR-0014) |
| فایل‌ها | MinIO + LaTeX→PDF | Markdown در DB | در انتظار تصمیم (ADR-0007؛ تا حدی با ADR-0012 برطرف شد) |
| نشست | JWT access+refresh | HMAC cookie | در انتظار تصمیم (ADR-0004؛ ADR-0014) |
| پرداخت | زرین‌پال + وب‌هوک | mock «پرداخت‌یار» | در انتظار تصمیم (ADR-0005؛ ADR-0014) |
| کلاس | WebRTC + ضبط | چت + تخته (socket.io) | در انتظار تصمیم (ADR-0006؛ ADR-0014) |
| استقرار | Docker/K8s | لوکال (dev-only) | [DEPLOYMENT.md](DEPLOYMENT.md) |

## 10. اهداف غیر (Non-goals فعلی)

- بدون هوش مصنوعی (فاز ۴)، بدون اپ موبایل نیتیو در MVP (استراتژی موبایل: ADR-0020 — PWA + اپ Android به‌صورت TWA)، بدون اعلان ایمیلی
- بدون جستجوی تمام‌متن اختصاصی (Elasticsearch/Meilisearch بعد از PostgreSQL)
