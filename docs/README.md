# 📚 مستندات مُنت‌آموز

> **چشم‌انداز (یک پاراگراف):** ساخت **کتابخانهٔ دیجیتال زنده‌ای** از جزوه‌های درسی ایران که در آن معلم‌ها جزوه می‌گذارند، جامعه بازبینی و بهبود می‌دهد (مثل همکاری گیت‌محور روی کد)، بهترین نسخهٔ هر درس برای همه رایگان و آزاد می‌ماند، و به‌تدریج کلاس آنلاین، دورهٔ ویدیویی، آزمون‌ساز و دستیار هوشمند روی همین پایه سوار می‌شود.

## نقشهٔ مستندات

| سند | برای چه کسی | محتوا |
|---|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | برنامه‌نویس | معماری **فعلی** (واقعیت کد، نه آرزو) |
| [DECISIONS.md](DECISIONS.md) | همه | فهرست تصمیم‌های فنی پذیرفته‌شده |
| [adr/](adr/) | برنامه‌نویس، نگهدارنده | ۲۸ سند ADR با دلیل و پیامد |
| [ROADMAP.md](ROADMAP.md) | همه | فازهای انجام‌شده و پیش‌رو |
| [CONTRIBUTING.md](CONTRIBUTING.md) | مشارکت‌کننده | مسیر مشارکت هر نقش |
| [DEVELOPMENT.md](DEVELOPMENT.md) | برنامه‌نویس | محیط توسعه، گردش کار DB، عیب‌یابی |
| [GIT-STRATEGY.md](GIT-STRATEGY.md) | برنامه‌نویس | شاخه‌ها، کامیت، انتشار |
| [DEPLOYMENT.md](DEPLOYMENT.md) | DevOps | طرح استقرار پروداکشن (طرح، هنوز پیاده نشده) |
| [plans/production-readiness.md](plans/production-readiness.md) | نگهدارنده، DevOps | برنامهٔ MVP → production-ready: دروازه‌ها G0–G3، workstreamها، موج‌ها و وابستگی‌های مالک |
| [plans/ux-fixes.md](plans/ux-fixes.md) | طراح، توسعه‌دهنده | برنامهٔ واحد اصلاحات UX صفحه‌های سرویس: ادغام بازبینی ۲۰۲۶-۱۲-۲۲ (`P91.x`)، آزمون شخصیت‌ها (`P92.x`) و بازبینی اجرایی ۲۰۲۶-۱۲-۲۵ (`P94.x`)؛ حکم هر تسک، تصمیم‌های گرفته‌شده و باز، فازهای توسعهٔ A–E و بازآزمایی |
| [plans/pamphlet-engine.md](plans/pamphlet-engine.md) | توسعه‌دهنده، نگهدارنده | برنامهٔ فازبندی‌شدهٔ موتور جزوه: پذیرش/نمایش/خروجی کامل برای Markdown، LaTeX، Typst و HTML (`P93.x`)، معماری پیشنهادی، تصمیم‌های باز ADR-0023 و ماتریس پذیرش |
| [plans/pamphlet-service-redesign.md](plans/pamphlet-service-redesign.md) | طراح، توسعه‌دهنده، نگهدارنده | برنامهٔ اجرایی بازطراحی سرویس جزوه پس از انتخاب‌های مالک در `/lab` (2026-12-28): دو موج `P104.x`/`P105.x` — دو دروازهٔ مشارکت، واژه‌های فارسی، دریافت PDF، بازچینی صفحهٔ جزوه، کارت نسخه، قفسهٔ مبحث و امتیاز منتخب؛ معیار پذیرش و ماتریس تست |
| [security/auth-review-2026-12.md](security/auth-review-2026-12.md) | نگهدارنده، امنیت | بازبینی امنیتی جریان‌های احراز هویت (P56): یافته‌ها، رفع‌شده‌ها و پیگیری‌ها |
| [BRAND.md](BRAND.md) | طراح، همه | هویت بصری، پالت، لحن |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | همه | کد رفتاری |
| [../SECURITY.md](../SECURITY.md) | امنیت | گزارش آسیب‌پذیری |
| [../CHANGELOG.md](../CHANGELOG.md) | همه | تاریخچهٔ نسخه‌ها |
| [archive/](archive/) | مورخ 😄 | اسناد چشم‌انداز اولیه (2026-10) + نسخهٔ بازنشستهٔ فایل راهنمای عامل توسعه (2026-11) — فقط‌خواندنی |
| [../PROJECT_STATUS.md](../PROJECT_STATUS.md) | نگهدارنده، عامل توسعه | وضعیت اجرایی پروژه، Task Registry، Session Handoff |
| [../DEVELOPMENT_ORCHESTRATION_PROTOCOL.md](../DEVELOPMENT_ORCHESTRATION_PROTOCOL.md) | نگهدارنده، عامل توسعه | پروتکل چرخهٔ کار، گیت‌ها، قالب پرامپت |
| [../PROJECT_DOCUMENTATION_GUIDE.md](../PROJECT_DOCUMENTATION_GUIDE.md) | همه | مسئولیت هر سند و قواعد به‌روزرسانی |
| [TESTING.md](TESTING.md) | برنامه‌نویس | فرمان‌های تست + Hygiene Tests |
| [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | همه | قابلیت‌های پیاده‌شده در برابر برنامه‌ریزی‌شده + فهرست تصمیم‌های محصولی (PD) |
| [product/](product/) | همه | تصمیم‌های محصولی تأییدشده: [PD-0001 کتابخانهٔ شخصی و جزوه‌های زنده](product/pd-0001-personal-library-live-notes.md) + [PD-0002 موتور Typst و مهاجرت تدریجی](product/pd-0002-typst-migration.md) + [PD-0003 زیرنویس دوره‌های ویدیویی](product/pd-0003-course-subtitles.md) + [PD-0004 زبان بصری جزوه‌نویسی](product/pd-0004-pamphlet-authoring-visual-language.md) + [PD-0005 دسترس‌پذیری](product/pd-0005-accessibility-coverage.md) + [PD-0006 بازبینی دامنهٔ پلتفرم](product/pd-0006-platform-scope-review-2026-12-21.md) + اپیک `EPIC-PL` + [ماتریس پذیرش PL-17](product/pl-17-acceptance-matrix.md) |
| [design/](design/) | طراح، توسعه‌دهنده | تصمیم‌های طراحی تأییدشده: [DD-0001 زبان بصری موبایل مینیمال تیره](design/dd-0001-minimal-dark-mobile-design-system.md) + [assets/mobile/](assets/mobile/) (مرجع تصویری موبایل — تحویل‌شده 2026-12-14) + [بازبینی UX ۲۰۲۶-۱۲-۲۲](design/ux-review-2026-12-22.md) (بازخورد بازبین و تسک‌های `P91.x`؛ یافته‌های آزمون شخصیت‌ها و `P92.x` در [plans/ux-fixes.md](plans/ux-fixes.md)) |
| [ROADMAP_RECOVERY.md](ROADMAP_RECOVERY.md) | نگهدارنده | بازیابی نقشهٔ راه تاریخی + گزارش Contributor Hygiene Audit |

> **افزوده در 2026-11-28** (تسک مستندسازی/bootstrap): سه سند ریشهٔ `PROJECT_STATUS.md` / `DEVELOPMENT_ORCHESTRATION_PROTOCOL.md` / `PROJECT_DOCUMENTATION_GUIDE.md` مرجع وضعیت اجرایی و گردش‌کار هستند؛ `docs/ROADMAP_RECOVERY.md` شواهد بازیابی نقشهٔ راه و ممیزی هویت Contributorها را نگه می‌دارد.

## مسیر پیشنهادی بر اساس نقش

- **معلم:** [CONTRIBUTING.md بخش معلم](CONTRIBUTING.md) → [ROADMAP.md](ROADMAP.md) → گروه تلگرام
- **توسعه‌دهندهٔ تازه‌وارد:** [../README.md شروع سریع](../README.md) → [DEVELOPMENT.md](DEVELOPMENT.md) → [ARCHITECTURE.md](ARCHITECTURE.md) → [DECISIONS.md](DECISIONS.md) + [adr/](adr/)
- **کاربر عادی:** [../README.md](../README.md) کافی است

## کجا کمک بگیرم؟

- **تلگرام:** [t.me/MontAmooz](https://t.me/MontAmooz) — سریع‌ترین راه
- **Discussions گیت‌هاب:** پس از راه‌اندازی ریموت (P2) فعال می‌شود
- **ایمیل بنیان‌گذار:** `mohammad.montajebii@gmail.com`
- **امنیت:** فقط ایمیل — [SECURITY.md](../SECURITY.md)

## قانون طلایی

**پیش از پیشنهاد هر تغییر فنی، [docs/DECISIONS.md](DECISIONS.md) و [docs/adr/](adr/) را بخوانید.** اگر با ADR مخالفید، ADR جدید پیشنهاد دهید — از واگرایی خاموش بپرهیزید.
