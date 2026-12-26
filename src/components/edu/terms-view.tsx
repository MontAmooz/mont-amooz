"use client";

// مُنت‌آموز — شرایط استفاده (#/terms, P28). Static legal/trust page; the
// draft notice stays until a human legal review happens before public launch.

import { ArrowRight, FileText } from "lucide-react";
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

export function TermsView() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <a
        href="#/"
        className="inline-flex items-center gap-1 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowRight className="size-4" aria-hidden="true" /> بازگشت به خانه
      </a>

      <div className="mt-4 flex items-center gap-3">
        <span className="flex size-12 items-center justify-center border-2 border-edge bg-primary text-white max-lg:text-[#0B0B0B]">
          <FileText className="size-6" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-black md:text-3xl">شرایط استفاده</h1>
          <p className="mt-1 text-sm font-bold text-muted-foreground">
            قواعد استفاده از مُنت‌آموز برای دانش‌آموزان، معلمان و همهٔ اعضای جامعه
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

      <Section title="ماهیت پلتفرم">
        <p>
          مُنت‌آموز یک کتابخانهٔ مکمل آموزشی و جامعهٔ مشارکتی است؛ جایگزین آموزش رسمی
          نیست. محتوای اینجا مکمل کتاب‌های درسی و کلاس مدرسه است و هیچ نمره، مدرک یا
          گواهی رسمی نمی‌دهد. تصمیم‌های آموزشی رسمی را با معلم و مدرسهٔ خودتان بگیرید.
        </p>
      </Section>

      <Section title="حساب کاربری و مسئولیت‌ها">
        <p>
          برای بارگذاری، نقد و مشارکت باید حساب بسازید. اطلاعات حسابتان باید درست باشد و
          رمز عبورتان را خودتان محافظت کنید. حساب شخصی است؛ فعالیتی که با آن انجام می‌شود
          به عهدهٔ صاحب حساب است. اگر زیر ۱۸ سال دارید، با اجازهٔ والد یا سرپرست استفاده کنید.
        </p>
      </Section>

      <Section title="محتوای کاربر و مجوزها">
        <p>
          حق مؤلف محتوایی که می‌سازید نزد شما می‌ماند و نام شما کنار اثرتان حفظ می‌شود. با
          انتشار جزوه در مُنت‌آموز، آن را تحت مجوز{" "}
          <span className="oeg-mono" dir="ltr">CC BY-SA 4.0</span> در اختیار جامعه قرار
          می‌دهید تا دیگران هم بتوانند با نام شما بازنشرش دهند و بهترش کنند. کد پلتفرم
          آزاد و تحت مجوز <span className="oeg-mono" dir="ltr">AGPLv3</span> منتشر شده است.
          فقط محتوایی بارگذاری کنید که حق انتشارش را دارید.
        </p>
      </Section>

      <Section title="بازارچهٔ تدریس و کارمزد">
        <p>
          معلمان می‌توانند کلاس خصوصی و دوره برگزار کنند و از این راه درآمد داشته باشند.
          مُنت‌آموز بابت ارائهٔ این خدمات کارمزد می‌گیرد؛ مبلغ و سهم هر طرف پیش از ثبت
          هر سفارش نمایش داده می‌شود. تا فعال شدن درگاه پرداخت رسمی، پرداخت‌ها در کیف پول
          نمایشی ثبت می‌شوند و تراکنش واقعی بانکی انجام نمی‌شود.
        </p>
      </Section>

      <Section title="رفتار ممنوع">
        <ul className="list-disc space-y-1 ps-5">
          <li>توهین، آزار، تهدید یا تبعیض نسبت به افراد؛</li>
          <li>انتشار محتوای غیرقانونی یا نقض حق مؤلف دیگران؛</li>
          <li>جعل هویت، اسپم، تبلیغ مزاحم یا دستکاری امتیازها؛</li>
          <li>تلاش برای دسترسی غیرمجاز به حساب‌ها یا سیستم‌ها؛</li>
          <li>بارگذاری بدافزار یا هر چیزی که امنیت پلتفرم را تهدید کند.</li>
        </ul>
      </Section>

      <Section title="تعلیق حساب">
        <p>
          گزارش تخلف از سوی جامعه بررسی می‌شود. محتوای خلاف این شرایط ممکن است پنهان شود
          و حساب متخلف موقتاً تعلیق شود. اگر فکر می‌کنید اشتباهی رخ داده، از راه تماس
          پایین صفحه اعتراض دهید.
        </p>
      </Section>

      <Section title="سلب مسئولیت">
        <p>
          محتوای مُنت‌آموز را جامعه تولید می‌کند؛ ما تلاش می‌کنیم کیفیت را با داوری جمعی
          بالا نگه داریم اما دقت، کامل بودن یا مناسب بودن هر جزوه برای هر هدفی را تضمین
          نمی‌کنیم. سرویس «همان‌گونه که هست» ارائه می‌شود و ممکن است گاهی به‌روزرسانی یا
          در دسترس نباشد.
        </p>
      </Section>

      <Section title="تغییر شرایط و تماس">
        <p>
          این شرایط ممکن است با رشد پلتفرم به‌روزرسانی شود؛ نسخهٔ معتبر همیشه همین صفحه با
          تاریخ بالا است. برای پرسش یا گزارش با ما در تماس باشید:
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

      <p className="mt-10 border-t-2 border-border pt-4 text-sm">
        <a href="#/privacy" className="font-bold text-primary hover:underline">
          حریم خصوصی
        </a>{" "}
        را هم بخوانید.{" "}
        <a href="#/" className="font-bold text-muted-foreground hover:text-foreground hover:underline">
          بازگشت به خانه
        </a>
      </p>
    </div>
  );
}
