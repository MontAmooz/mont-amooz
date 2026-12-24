## گزارش QA — اصلی (6f5a57b)

### أرقامsuite
- فایل‌های تست: 73
- فایل‌های پاس شده: 38
- فایل‌های_FAILED: 35
- کل تست‌ها: 798
- تست‌های پاس شده: 378
- تست‌های_FAILED: 380
- تست‌هایgórizده شده: 40

### یافته‌ها
 bulk of Failures (ENOENT `/tmp/oeg-test-url.txt`) ناشی از سرور توسعه‌ای که خام起動 نشود. gdy server روشن، بسیاری از "فشلها" از بین می‌روند یا تست‌هایExpected auth (401) می‌شوند.

### باگ‌های واقعی
1. ** desk-rate-limit** — جدول `rateLimitAttempt` در DB تست وجود ندارد. `checkRateLimit` در `src/lib/server/rate-limit.ts` باعث 500 Internal Server Error در ثبت‌نام و ورود می‌شود وقتی نرخ محدودیت فعال است. **شدت: بالا**.

2. PWA Manifest — ✅ درست است: `dir="rtl"`, `lang="fa"`,-icons، `theme_color="#dd614c"`.

3. RTL/Persian — ✅ پشتیبانی صحیح: `<html lang="fa" dir="rtl">`، کامپوننت‌ها `dir="rtl"` have Vazirmatn. هیچ geriçek مشکلslide‌ای نبود.

### اشکالات باز شده (GitHub issues)
| شدت | خط |
|---|---|
| بالا | جدول rate-limit Attemptmissing در DB تست → 500 در.register/login |
| متوسط | suite تست نیاز به سرور دارد (ENOENT بدونش) |
| پایین | هیچ |

### verdict
اپلیکیشن سالم است وقتی سرورdevelopment روشن است. "Failures"uite اصلی infrastructural هستند و یک باگ واقعی ندارید: **table rate-limit** . پس از رفعschema، نرخ عبور رفته و تست‌های امنیتی (401) پاک می‌شوند.