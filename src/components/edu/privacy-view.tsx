"use client";

// مُنت‌آموز — حریم خصوصی (#/privacy, P28). Static legal/trust page; the
// draft notice stays until a human legal review happens before public launch.

import { ArrowRight, ShieldCheck } from "lucide-react";
import { faDate } from "@/lib/format";
import { InfoNote } from "./bits";

const UPDATED_AT = "2026-12-12";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-black md:text-xl">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-8 text-muted-foreground md:text-base">{children}</div>
    </section>
  );
}

export function PrivacyView() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <a
        href="#/"
        className="inline-flex items-center gap-1 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowRight className="size-4" aria-hidden="true" /> بازگشت به خانه
      </a>

      <div className="mt-4 flex items-center gap-3">
        <span className="flex size-12 items-center justify-center border-2 border-edge bg-gold text-white max-lg:text-[#0B0B0B]">
          <ShieldCheck className="size-6" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-black md:text-3xl">حریم خصوصی</h1>
          <p className="mt-1 text-sm font-bold text-muted-foreground">
            چه داده‌هایی جمع می‌شود، چرا، و چه حقوقی بر آن‌ها دارید
          </p>
        </div>
      </div>

      <p className="mt-4 text-xs font-bold text-muted-foreground">
        تاریخ به‌روزرسانی: <time dateTime={UPDATED_AT}>{faDate(UPDATED_AT)}</time>
        <span className="oeg-mono mx-2" dir="ltr">
          ({UPDATED_AT})
        </span>
      </p>

      <div className="mt-4">
        <InfoNote>
          این متن پیش‌نویس است و قبل از افتتاح رسمی باید بازبینی حقوقی شود.
        </InfoNote>
      </div>

      <Section title="چه داده‌هایی جمع می‌شود">
        <ul className="list-disc space-y-1 ps-5">
          <li>
            <span className="font-bold text-foreground">حساب:</span> ایمیل، نام و نام‌خانوادگی و
            رمز عبور (فقط به‌صورت هش‌شده ذخیره می‌شود، نه متن ساده).
          </li>
          <li>
            <span className="font-bold text-foreground">پروفایل:</span> نام نمایشی، بیو و تخصصی که
            خودتان وارد می‌کنید.
          </li>
          <li>
            <span className="font-bold text-foreground">مشارکت‌ها:</span> جزوه‌ها، بازخوردها،
            درخواست‌های ادغام، پرسش و پاسخ‌ها، پیشرفت دوره و نتایج آزمون.
          </li>
          <li>
            <span className="font-bold text-foreground">پیام‌ها و اعلان‌ها:</span> گفتگوهای داخلی
            پلتفرم و اعلان‌های مربوط به فعالیت شما.
          </li>
          <li>
            <span className="font-bold text-foreground">کیف پول نمایشی:</span> تراکنش‌های داخلی
            شارژ و خرید؛ هیچ شمارهٔ کارت بانکی روی پلتفرم ذخیره نمی‌شود.
          </li>
          <li>
            <span className="font-bold text-foreground">نشست:</span> کوکی{" "}
            <span className="oeg-mono" dir="ltr">ma_session</span> برای نگه داشتن ورود
            شما بین صفحه‌ها.
          </li>
        </ul>
      </Section>

      <Section title="چرا این داده‌ها را لازم داریم">
        <p>
          برای ارائهٔ سرویس (ورود، نمایش جزوه‌ها، مشارکت و تاریخچه، شبکه‌سازی معلم و
          دانش‌آموز، بازارچه و کیف پول نمایشی)، ارسال اعلان‌ها، حفظ امنیت و جلوگیری از
          سوءاستفاده، و بهتر کردن پلتفرم. داده‌های شما را نمی‌فروشیم و برای تبلیغات به
          دیگران نمی‌دهیم.
        </p>
      </Section>

      <Section title="نگهداری">
        <p>
          داده‌ها تا زمانی که حساب شما فعال است و برای ارائهٔ سرویس لازم‌اند نگهداری
          می‌شوند. محتوایی که عمومی منتشر کرده‌اید (جزوه، بازخورد، پرسش) ممکن است پس از
          حذف حساب هم به‌صورت ناشناس در تاریخچهٔ جامعه بماند. اگر می‌خواهید حساب یا
          داده‌تان حذف شود، از راه تماس درخواست دهید.
        </p>
      </Section>

      <Section title="اشتراک‌گذاری">
        <p>
          دادهٔ شما فقط با سرویس‌ها و زیرساخت‌هایی که برای اجرای پلتفرم لازم‌اند به اشتراک
          گذاشته می‌شود (مثل میزبانی و پایگاه داده) و در حد نیاز سرویس. محتوایی که خودتان
          عمومی منتشر می‌کنید برای همهٔ کاربران دیدنی است. ما اطلاعات شما را نمی‌فروشیم.
        </p>
      </Section>

      <Section title="حقوق شما">
        <p>
          می‌توانید به داده‌های حسابتان دسترسی بگیرید، پروفایل و اطلاعاتتان را در صفحهٔ
          پروفایل اصلاح کنید، یا حذف آنها را درخواست دهید. برای این درخواست‌ها با ایمیل
          زیر بنویسید:
        </p>
        <p>
          <a
            href="mailto:mohammad.montajebii@gmail.com"
            className="oeg-mono font-bold text-primary hover:underline"
            dir="ltr"
          >
            mohammad.montajebii@gmail.com
          </a>
        </p>
      </Section>

      <Section title="کوکی‌ها">
        <p>
          در حال حاضر پلتفرم از کوکی نشست{" "}
          <span className="oeg-mono" dir="ltr">ma_session</span> برای نگه داشتن ورود شما
          استفاده می‌کند؛ این کوکی امضاشده است و پس از خروج یا پایان اعتبارش پاک می‌شود.
          صفحات عمومی (مثل جزوه‌ها) بدون کوکی هم قابل مشاهده‌اند.
        </p>
      </Section>

      <Section title="امنیت">
        <p>
          رمز عبور با تابع هش <span className="oeg-mono" dir="ltr">scrypt</span> ذخیره
          می‌شود و کوکی نشست امضای رمزنگاری‌شده دارد تا قابل جعل نباشد. با این حال هیچ
          سرویسی امنیت مطلق را تضمین نمی‌کند؛ رمز عبور خود را با کسی به اشتراک نگذارید و
          اگر چیزی مشکوک دیدید به ما اطلاع دهید.
        </p>
      </Section>

      <p className="mt-10 border-t-2 border-border pt-4 text-sm">
        <a href="#/terms" className="font-bold text-primary hover:underline">
          شرایط استفاده
        </a>{" "}
        را هم بخوانید.{" "}
        <a href="#/" className="font-bold text-muted-foreground hover:text-foreground hover:underline">
          بازگشت به خانه
        </a>
      </p>
    </div>
  );
}
