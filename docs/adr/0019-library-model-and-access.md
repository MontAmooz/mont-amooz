# ADR-0019 — مدل دادهٔ کتابخانهٔ شخصی و helper دسترسی مشترک (PL-02)

- Status: ACCEPTED
- Date: 2026-12-17
- نتیجهٔ: پاسخ‌های مالک در PD-0001 §11 (Q5/Q6/Q10/Q11/Q12) + طرح §7.1؛ پیش‌نیاز PL-05
- Implementation: شروع نشده (PL-05)

## Context

هیچ مدل library/favorite/bookmark وجود ندارد (PD-0001 §7.1). طرح پیشنهادی §7.1 یک `LibraryEntry` با `removedAt` نرم و `@@unique([userId, pamphletId, removedAt])` بود. نکتهٔ فنی: در SQLite و PostgreSQL، NULL در ایندکس یکتا **متمایز** شمرده می‌شود، پس آن قید چند رکورد فعالِ هم‌زمان برای یک (کاربر، جزوه) را جلوگیری نمی‌کند. هم‌چنین PD-0001 در §7.6 پیشنهاد کرد قاعدهٔ دسترسی خواندن در یک helper مشترک باشد، نه پراکنده در routeها.

پاسخ‌های محصول: افزودن خودکار (دوره/خرید) و دستی (Q11)؛ اعلان نسخهٔ جدید برای بوکمارک‌کنندگان و در نبود آن‌ها جزوه‌های اخیراً دیده‌شده (Q5)؛ بازگشت وجه → حذف، پایان دوره → ماندن (Q6)؛ جزوهٔ حذف‌شده → ورودی می‌ماند با «در دسترس نیست» (Q10)؛ کتابخانه در export حساب هست و با حذف حساب کاملاً پاک می‌شود (Q12).

## Decision

### مدل داده (MVP؛ حذف سخت)

```prisma
model LibraryEntry {
  id           String    @id @default(cuid())
  userId       String
  pamphletId   String
  source       String    @default("MANUAL") // MANUAL | COURSE | PURCHASE (پس از پرداخت واقعی)
  sourceId     String?   // courseId و مانند آن، بدون FK (الگوی Report.targetId)
  addedAt      DateTime  @default(now())
  lastOpenedAt DateTime?
  user         User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  pamphlet     Pamphlet  @relation(fields: [pamphletId], references: [id], onDelete: Cascade)
  @@unique([userId, pamphletId])
  @@index([userId, lastOpenedAt])
  @@index([pamphletId])
}
```

- **حذف سخت، نه `removedAt`:** با NULLهای متمایز، نرم‌حذف بدون ایندکس جزئی یا ستون active کار نمی‌کند و تاریخچهٔ حذف امروز خواستهٔ محصول نیست. اگر روزی audit لازم شد، جدول رویداد جدا اضافه می‌شود.
- `source` رشتهٔ مستند است (الگوی `role`/`Notification.type`)؛ `PURCHASE` تا رسیدن درگاه واقعی رزرو می‌شود.

### قواعد (پاسخ‌های محصول به کد)

| موضوع | قاعده |
|---|---|
| افزودن (Q11) | خودکار با ثبت‌نام دوره (source=COURSE، sourceId=courseId)؛ دستی از UI جزوه (source=MANUAL). خرید پس از پرداخت واقعی. |
| حذف (Q6) | بازگشت وجه → حذف ورودی؛ پایان دوره → ورودی می‌ماند. |
| جزوهٔ پنهان/حذف‌شده (Q10) | ورودی می‌ماند؛ فهرست «در دسترس نیست» نشان می‌دهد؛ باز کردن مسدود است. |
| «بوکمارک» (Q5) | در MVP همان ورودی دستی (MANUAL) است؛ اعلان تغییر نسخه به کاربران دارای ورودی کتابخانه می‌رود. fallback «اخیراً دیده‌شده» امروز منبع داده ندارد و به PL-13 سپرده می‌شود. |
| Export/حذف حساب (Q12) | ورودی‌ها در export می‌آیند و با cascade حذف حساب پاک می‌شوند. |

### helper دسترسی مشترک

`canReadPamphlet(userId: string | null, pamphletId: string, context?)` یک نتیجهٔ تفکیک‌شده برمی‌گرداند (`{ canRead: true }` یا `{ canRead: false, reason: "HIDDEN" | "COURSE_REQUIRED" | "PURCHASE_REQUIRED" }`) تا UI «در دسترس نیست» را از 403 جدا کند:

- جزوهٔ `hiddenAt`دار → فقط نویسنده/ادمین.
- جزوهٔ وابسته به دوره (رابطهٔ PL-11) → ثبت‌نام فعال لازم است.
- جزوهٔ پولی → entitlement (امروز وجود ندارد؛ با پرداخت واقعی به همین helper اضافه می‌شود).

همین helper در فهرست کتابخانه، خوانندهٔ زنده و صدور URL امضاشده استفاده می‌شود؛ هیچ URL امضاشده‌ای برای محتوای غیرمجاز صادر نمی‌شود. تست‌های منفی (لو نرفتن ورودی در پاسخ فهرست، ریسک R3) الزامی است.

## Rationale

- یکتا بودن فعال با `@@unique([userId, pamphletId])` ساده و درست است؛ پیچیدگی نرم‌حذف امروز فایدهٔ اثبات‌شده ندارد.
- helper مشترک تنها راه جلوگیری از واگرایی قاعدهٔ دسترسی بین فهرست، خواننده و لینک امضاشده است.
- حجم نوشتن کتابخانه پایین است؛ محدودیت تک‌نویسندهٔ SQLite (ADR-0015) مسئلهٔ این فیچر نیست.

## Consequences

(+) فهرست/خواننده/لینک دانلود یک قاعدهٔ دسترسی مشترک دارند؛ مدل کوچک است.
(−) هر تغییر اسکیما بازسازی CI artifact (ADR-0010) و مهاجرت جدید لازم دارد (الان با `P47` ممکن است).
(−) اعلان «اخیراً دیده‌شده» تا تصمیم PL-13 پیاده نمی‌شود.

## Migration plan (PL-05)

1. اسکیما + مهاجرت (`prisma/migrations`؛ backfill لازم نیست چون جدول جدید است).
2. helper دسترسی + تست‌های مثبت/منفی.
3. API فهرست/افزودن/حذف/بازکردن + تست.
4. UI در PL-06.

## Review trigger

- نیاز به تاریخچهٔ حذف/audit → جدول رویداد.
- شروع پرداخت واقعی → source=PURCHASE و قاعدهٔ entitlement در helper.
