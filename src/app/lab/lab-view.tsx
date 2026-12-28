"use client";

// Lab page (presentation only): the pamphlet-service redesign.
// The tested Git-inspired workflow (find the best pamphlet per topic, browse,
// download, fork, edit, republish, merge suggestion) confused school students
// and teachers with no GitHub background. This page presents the redesigned
// service, dimension by dimension, with 2–3 options each and a live sketch of
// the key screens. Nothing here touches the real DB or API — the owner picks
// one option per dimension, then the change is implemented on a branch.

import {
  BookMarked,
  Check,
  Copy,
  CopyPlus,
  FileDown,
  PencilLine,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { faNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

// ---------- data ----------

interface LabOption {
  id: string;
  name: string;
  tag?: string; // «پیشنهاد من» و…
  summary: string; // یک خط
  detail: string; // شرح کوتاه
  pros: string[];
  cons: string[];
}

interface LabDimension {
  id: string;
  section: number; // 1 یافتن | 2 مشارکت | 3 واژه‌ها | 4 دریافت | 5 صفحهٔ جزوه | 6 اجرا
  title: string;
  question: string;
  why?: string;
  options: LabOption[];
}

const DIMENSIONS: LabDimension[] = [
  // ---------- section 1: یافتن و دسته‌بندی ----------

  {
    id: "shelf",
    section: 1,
    title: "قلب سرویس: پیدا کردن «بهترین جزوهٔ هر مبحث» حول چه چیزی بنا شود؟",
    question: "ساختار یافتن جزوه چه باشد؟",
    why: "امروز جزوه‌ها فهرستِ ردیف‌اند با فیلتر و مرتب‌سازی (جدیدترین/برترین/پربازدید)؛ «بهترینِ هر مبحث» ابزاری جایی ندارد و کاربر باید فهرست را بخواند و خودش قضاوت کند. این بزرگ‌ترین تصمیمِ بازطراحی است.",
    options: [
      {
        id: "shelf",
        name: "قفسهٔ مبحث",
        tag: "پیشنهاد من",
        summary: "هر ترکیب «پایه + درس + مبحث» یک صفحهٔ قفسه است؛ روی هر قفسه یک جزوهٔ «منتخب» بالا می‌ایستد و «گزینه‌های دیگر» زیرش.",
        detail: "مسیر: مقطع ← پایه ← درس ← مبحث. فهرست مبحث‌ها از فصل‌های کتاب درسی می‌آید و جزوه‌ها با دسته‌بندی فعلی (پایه/درس/فصل) روی قفسهٔ درست می‌نشینند؛ مدل جزوه عوض نمی‌شود.",
        pros: [
          "دانش‌آموز جوابِ «کدام جزوه؟» را بدون قضاوت شخصی می‌گیرد",
          "مسیر سه‌سطحی همان ذهنیت مدرسه است (کتاب ← فصل)",
          "گزینه‌های دیگر زیر منتخب، مقایسه و اعتماد می‌سازند",
        ],
        cons: [
          "فهرست اولیهٔ مبحث‌ها یک بار باید ساخته شود (بوت‌استرپ)",
          "اگر منتخب ضعیف انتخاب شود، بدترین جای ممکن دیده می‌شود — پادزهر: فرمولِ باز و گزینه‌های دیگر",
        ],
      },
      {
        id: "wiki",
        name: "جزوهٔ واحد هر مبحث (مدل ویکی)",
        summary: "در هر مبحث فقط یک جزوهٔ رسمی؛ همه در همان مشارکت می‌کنند و نسخه‌ها یکجا بالا می‌روند.",
        detail: "مثل ویکی‌پدیا. مشارکت ساده می‌شود، ولی تنوع از بین می‌رود و جزوه‌های موجود به یک سند تبدیل می‌شوند.",
        pros: ["یک جواب قطعی و بدون انتخاب", "مشارکت همه در یک مکان"],
        cons: [
          "تنوع سبک معلم‌ها حذف می‌شود؛ با روحیهٔ مالکیت (CC BY-SA) و جزوه‌های موجود نمی‌خواند",
          "بازسازی بزرگِ داده؛ داوری یک نقطهٔ گلوگاه می‌شود",
        ],
      },
      {
        id: "ranking",
        name: "فقط رتبه‌بندیِ بهتر",
        tag: "مینیمال",
        summary: "ساختار امروز می‌ماند؛ فقط مرتب‌سازی ترکیبی و برچسب «پیشنهاد ما» روی ردیف اول.",
        detail: "کوچک‌ترین تغییر؛ بدون صفحهٔ جدید.",
        pros: ["هیچ معماری جدیدی نمی‌خواهد"],
        cons: ["حس «قفسهٔ آماده» نمی‌سازد؛ کاربر هنوز باید فهرست را بخواند", "مشکل مسیر مشارکت را هم حل نمی‌کند"],
      },
    ],
  },
  {
    id: "best-picker",
    section: 1,
    title: "«منتخب» هر مبحث را کی تعیین کند؟",
    question: "مبنای انتخاب «منتخب» چه باشد؟",
    why: "منتخبِ غلط، بدترین تبلیغ برای سرویس است؛ منتخبِ بدون معیار هم اعتماد نمی‌سازد. رأی‌های «بعد از خواندن» که از ADR-0026 داریم، همین‌جا قابل‌استفاده‌اند.",
    options: [
      {
        id: "composite",
        name: "امتیاز ترکیبی شفاف",
        tag: "پیشنهاد من",
        summary: "امتیاز = ستاره‌ها + «مفید بود» + شمار دریافت + تازگی نسخه؛ فرمول روی صفحهٔ مبحث نمایش داده می‌شود؛ نشان «تأیید داوری» جدا برای معلم‌ها.",
        detail: "بدون کار انسانی روزانه؛ شفاف و قابل‌اعتراض چون فرمول جلوی چشم است. رأیِ شاهد-مطالعه‌دارِ موجود مستقیم وارد امتیاز می‌شود.",
        pros: [
          "بدون وابستگی به داورِ انسانی، مقیاس‌پذیر",
          "فرمولِ باز، اعتماد می‌سازد و قابل‌تنظیم است",
          "با داوری جمعی (اصل ۹) هم‌سوست",
        ],
        cons: ["جزوهٔ تازه در شروع عقب می‌ماند (در روزهای اول ترتیب فقط داخلی می‌ماند)", "فرمول باید با دادهٔ واقعی تنظیم و آزمایش شود"],
      },
      {
        id: "vote",
        name: "رأی باز جامعه",
        summary: "منتخب = بیشترین رأی کاربران در آن مبحث.",
        detail: "ساده برای فهم؛ حس مالکیت جامعه.",
        pros: ["مکانیزم ساده و ملموس"],
        cons: ["در ترافیک کم رأی بی‌معنا می‌شود", "دستکاری و دعوت گروهی آسان است"],
      },
      {
        id: "curator",
        name: "داور انسانی",
        summary: "معلم داوطلب یا ادمین منتخب هر مبحث را نشانه می‌گذارد.",
        detail: "کیفیت کنترل‌شده؛ ولی کارِ مداوم می‌خواهد.",
        pros: ["بالاترین کنترل کیفیت"],
        cons: ["گلوگاه انسانی؛ با رشد مبحث‌ها مقیاس‌ناپذیر", "شفافیت کمتر از فرمولِ باز"],
      },
    ],
  },

  // ---------- section 2: مشارکت ----------

  {
    id: "participation",
    section: 2,
    title: "مسیر مشارکت: از «فورک / درخواست ادغام» به چه چیزی؟",
    question: "معلم یا دانش‌آموزی که ایرادی در جزوه دیده، مسیرش چه باشد؟",
    why: "مهم‌ترین ایراد تست. امروز برای اصلاح یک غلط تایپی: فورک ← ویرایش ← پیشنهاد ادغام ← تأیید نویسنده — چهار گام و سه واژهٔ غریبه. زیر پوست هم شش مفهوم موازی برای «بهبود جزوه» هست: فورک، فورکِ فورک، درخواست ادغام، امتیاز خطی، نسخه و تأیید نویسنده.",
    options: [
      {
        id: "suggestion-only",
        name: "فقط «پیشنهاد اصلاح»",
        summary: "خواننده متن موردنظر را نشان می‌دهد و پیشنهادش را می‌نویسد (حتی با عکس صفحه)؛ نویسنده می‌پذیرد یا رد. فورک از دید کاربر حذف.",
        detail: "آشناترین الگو برای غیر فنی (مثل پیشنهاد ویرایش گوگل‌داکس). مکانیزم کامل، بدون دروازهٔ دوم.",
        pros: ["کوتاه‌ترین مسیر برای رایج‌ترین کار (اصلاح کوچک)", "صفر واژهٔ فنی"],
        cons: ["بازنویسی‌های بزرگ جایی ندارند", "معلمی که می‌خواهد نسخهٔ خودش را درس بدهد بی‌مسیر می‌ماند"],
      },
      {
        id: "two-doors",
        name: "دو دروازهٔ روشن",
        tag: "پیشنهاد من",
        summary: "دروازهٔ ۱ «پیشنهاد اصلاح» برای اصلاح کوچک؛ دروازهٔ ۲ «ساخت نسخهٔ خودم» برای بازنویسی عمیق که جزوهٔ مستقل با نشان «برگرفته از …» می‌سازد.",
        detail: "«فورک» زیر پوستِ دروازهٔ ۲ هست (همان کپیِ نسخهٔ تأییدشده)، فقط دیگر واژهٔ کاربر نیست — و دیگر اجباری هم نیست، چون پیشنهاد اصلاح بدون فورک کار می‌کند. کسی که نسخهٔ خودش را ساخت، هر وقت خواست از همان‌جا «پیشنهاد اصلاح» به جزوهٔ اصلی فرستاد.",
        pros: [
          "هر کار واقعی مسیر خودش را دارد",
          "هیچ گام غریبه‌ای برای اصلاح کوچک نمی‌ماند",
          "امتیاز و تاریخچهٔ هر دو مسیر حفظ می‌شود",
        ],
        cons: [
          "دو دروازه باید از اول واضح جدا باشند (یک جملهٔ راهنما روی هر کدام)",
          "پیشنهادِ بدون فورک یعنی مدل دادهٔ جدید؛ PR سنگین‌تر از فقط-دروازهٔ-۱",
        ],
      },
      {
        id: "wizard",
        name: "ویزارد یک‌راه «مشارکت»",
        summary: "یک دکمهٔ واحد که با چند پرسش («چی دیدی؟ چی می‌خواهی؟») کاربر را مسیر می‌کند.",
        detail: "ورودی منفرد و کم‌سوگشت.",
        pros: ["برای کسی که نمی‌داند از کجا شروع کند، راهنماست"],
        cons: ["برای کارِ روشن (اصلاح متنِ جلوی چشم) مکالمهٔ اضافه است", "ویزارد چندمرحله‌ای در آزمون کاربران مصنوعی اصطکاک داشت (بارگذاری جزوه، H-1)"],
      },
    ],
  },
  {
    id: "acceptance",
    section: 2,
    title: "پذیرش پیشنهاد، وقتی نویسنده پاسخ نمی‌دهد",
    question: "چه کسی پیشنهاد اصلاح را می‌پذیرد؟ و اگر نویسنده غایب بود؟",
    why: "پیشنهادِ رهاشده، مشارکت را می‌کُشد: «دادم، هیچ‌کس جواب نداد». قاعدهٔ «پیشنهاد به نویسنده + مهلت خودکار» در ADR-0026 برای دسته‌بندی پذیرفته شده؛ همین قاعده این‌جا هم نشسته است.",
    options: [
      {
        id: "author-deadline",
        name: "نویسنده + مهلت خودکار",
        tag: "پیشنهاد من",
        summary: "نویسنده می‌پذیرد یا رد؛ اگر ۱۴ روز سکوت کند، رأی جامعه (یا معیار ترکیبی) اعمال می‌شود و در نسخه برچسب «خودکار» می‌خورد.",
        detail: "مالکیت نویسنده می‌ماند (PD-0001 Q1) ولی قفل نمی‌شود. برچسب «خودکار» روی نسخه، شفاف می‌کند که چه اتفاقی افتاده و نویسنده می‌تواند برگرداند.",
        pros: ["میز مشارکت هیچ‌وقت به سکوتِ یک نفر گره نمی‌خورد", "هم‌خوان با مکانیزم موجود ADR-0026 — یک سازوکار، دو جا"],
        cons: ["اعلان و پیمایشِ مهلت‌دار لازم است", "باید ساده توضیح داده شود تا «بی‌صدا عوض شدن» حساب نشود"],
      },
      {
        id: "author-only",
        name: "فقط نویسنده",
        summary: "هیچ اعمال خودکاری نیست؛ پیشنهاد بدون پاسخ می‌ماند.",
        detail: "کنترل کامل نویسنده.",
        pros: ["ساده‌ترین قاعده", "صفر ریسک اعمال ناخواسته"],
        cons: ["پیشنهادهای نویسندهٔ غایب می‌پوسند و انگیزهٔ مشارکت می‌رود"],
      },
      {
        id: "community-direct",
        name: "جامعهٔ مستقیم",
        summary: "با رسیدن آستانهٔ رأی، پیشنهاد خودش اعمال می‌شود؛ بدون نویسنده.",
        detail: "سریع‌ترین مسیر؛ بدون مهلت.",
        pros: ["سریع"],
        cons: ["مالکیت نویسنده بی‌صدا دور زده می‌شود", "در جزوه‌های کم‌خوان، چند رأی می‌شود تصمیم"],
      },
    ],
  },

  // ---------- section 3: واژه‌ها ----------

  {
    id: "wording",
    section: 3,
    title: "واژه‌ها و زبان صفحه‌ها",
    question: "واژه‌های پرکاربرد چه باشند؟",
    why: "واژهٔ غریبه هر دکمه را ریسک‌دار می‌کند؛ کاربر نمی‌داند «فورک» چیست که بزندش. متافورهای گیت («مثل گیت‌هاب»، «مثل پیام کامیت در گیت») هم فقط برای کسی معنا دارد که گیت بلد است — همان کسی که این جامعه نیست.",
    options: [
      {
        id: "full-persian",
        name: "فارسی کامل، بدون متافور گیت",
        tag: "پیشنهاد من",
        summary: "جدول واژه‌های پایین صفحه، همه‌جا اعمال می‌شود؛ آیکون‌های Git* با آیکون‌های معنایی (کپی، پیشنهاد، پذیرش) جایگزین می‌شوند.",
        detail: "شعار خانه («مثل گیت‌هاب، اما برای جزوه‌ها…») به «بهترین جزوهٔ هر مبحث — ساختهٔ همه» بدل می‌شود: وعدهٔ سرویس، نه الگوی فنی.",
        pros: ["یک واژه برای هر چیز، فارسی و آشنا", "هیچ اصطلاحی که «قبلاً از گیت‌هاب شنیده» لازم نباشد"],
        cons: ["برای توسعه‌دهندهٔ گیت‌کار، واژه‌های کد دیگر با رابط یکی نیستند (سند فنی خودش را دارد)"],
      },
      {
        id: "persian-plus",
        name: "فارسی + واژهٔ حرفه‌ای در راهنما",
        summary: "همه‌جا فارسی؛ فقط در راهنمای مشارکت، معادل fork/PR هم می‌آید.",
        detail: "پلی برای کسی که این مفاهیم را از گیت‌هاب می‌شناسد.",
        pros: ["کاربر فنی هم پیوند می‌زند"],
        cons: ["دو واژه برای یک چیز؛ راهِ بازگشتِ خاموش اصطلاحات فنی باز می‌ماند"],
      },
      {
        id: "icon-led",
        name: "آیکون‌محور",
        summary: "آیکون بزرگ + برچسب کوتاه فارسی؛ کمتر واژهٔ انتزاعی.",
        detail: "برای سوادِ پایین، تصویر زودتر از واژه فهمیده می‌شود.",
        pros: ["کم‌واژه"],
        cons: ["آیکونِ بی‌نام در آزمون‌ها ضعیف بود؛ فارسیِ خوب خودش کافی است", "آیکون گیت‌محور فعلی همان متافور را برمی‌گرداند"],
      },
    ],
  },

  // ---------- section 4: دریافت ----------

  {
    id: "download",
    section: 4,
    title: "دریافت: کدام قالب‌ها در صفحه باشند؟",
    question: "برای دانش‌آموزی که فقط می‌خواهد محتوا را بگیرد و درس بخواند، دکمهٔ دریافت چه باشد؟",
    why: "دو دکمهٔ موازی «دانلود PDF / دانلود HTML» تصمیمِ بیهوده می‌سازد؛ خروجی HTML برای جزوه‌های LaTeX/Typst هم اصلاً فعال نیست و پیام «فعال نیست» گیج‌کننده است. یادآوری: خروجی HTML در ADR-0023 پذیرفته شده؛ این گزینه یعنی بازنگری بخشی از آن ADR.",
    options: [
      {
        id: "pdf-only",
        name: "فقط PDF",
        tag: "پیشنهاد من",
        summary: "یک دکمهٔ «دریافت PDF»؛ اگر پیوست PDF اصل وجود دارد، همان فایل اصلی داده شود؛ خروجی HTML از رابط حذف و در ADR جدید ثبت می‌شود.",
        detail: "مسیر پیوست‌محور که برای جزوه‌های PDF-اصل وجود دارد (حالت PDF-first فعلی) به قاعدهٔ کل بدل می‌شود: اصلِ فایل اول، ساخت فایل فقط وقتی اصلی نیست.",
        pros: [
          "یک تصمیم، صفر سردرگمی برای خواننده",
          "پیام‌های خطای «موتور فعال نیست» از رابط می‌رود",
          "مسیر آیندهٔ «PDF برندشده» (PD-0006 #6) همین PDF است",
        ],
        cons: [
          "کسی که خروجی وب می‌خواست بی‌مسیر می‌شود (خارج از جامعهٔ هدف؛ API می‌تواند داخلی بماند یا حذف شود)",
          "بازنگری ADR-0023 لازم است",
        ],
      },
      {
        id: "primary-plus",
        name: "«دریافت» + گزینهٔ پیشرفته",
        summary: "دکمهٔ اصلی PDF؛ HTML و بقیه زیر «گزینه‌های پیشرفته».",
        detail: "پیش‌فرض ساده، حرفه‌ای هم پیدا می‌کند.",
        pros: ["همه‌چیز دسترس‌پذیر می‌ماند"],
        cons: ["منو بازکردن برای کار اصلی", "همان دو مسیر ذهنی، ضعیف‌تر"],
      },
      {
        id: "keep-two",
        name: "همان دو دکمه با توضیح",
        tag: "مینیمال",
        summary: "دو دکمه می‌مانند؛ هرکدام یک خط توضیح می‌گیرند («HTML برای…»).",
        detail: "نزدیک صفر تغییر.",
        pros: ["کم‌هزینه"],
        cons: ["ایراد اصلی (انتخاب بیهوده) سر جایش است"],
      },
    ],
  },

  // ---------- section 5: صفحهٔ جزوه ----------

  {
    id: "reader-page",
    section: 5,
    title: "صفحهٔ جزوه با ۷ تبِ امروز چه شود؟",
    question: "ساختار صفحهٔ جزوه برای خواننده چطور ساده شود؟",
    why: "امروز ۷ تب روی صفحهٔ جزوه است: محتوا، پیوست‌ها، تاریخچه، مشارکت‌کنندگان، بازخوردها، پرسش و پاسخ، درخواست‌های ادغام. خواننده دنبال محتواست؛ بقیه بارِ ذهنی‌اند و «مسیر مشارکت» را هم پنهان می‌کنند.",
    options: [
      {
        id: "three-parts",
        name: "سه بخش + نوار اقدام",
        tag: "پیشنهاد من",
        summary: "نوار اقدام بالای صفحه (دریافت PDF / پیشنهاد اصلاح / ساخت نسخهٔ خودم / کتابخانه)؛ بخش‌ها: محتوا، دریافت، نسخه‌ها؛ پرسش‌وپاسخ و بازخورد پایینِ همان صفحه، بدون تب.",
        detail: "پیوست‌ها داخل بخش «دریافت» می‌روند؛ «پیشنهادهای اصلاح» کنار نسخه‌ها نمایش داده می‌شود. هیچ محتوای فعلی حذف نمی‌شود، فقط بازچینی می‌شود. نمونهٔ زنده در بالای همین صفحه.",
        pros: [
          "تب ۷ ← ۳؛ اقدام‌ها اولِ صفحه و همیشه در دسترس",
          "مسیر مشارکت دیده می‌شود، نه پنهان در تب هفتم",
          "بخش‌های خالی رندر نمی‌شوند تا صفحه سنگین نشود",
        ],
        cons: ["بازچینی بزرگِ صفحهٔ جزوه؛ تست E2E فعلی به‌روز می‌خواهد", "بخش پایین صفحه بلندتر می‌شود (پرسش‌وپاسخ موجود)"],
      },
      {
        id: "single-scroll",
        name: "یک اسکرول پیوسته",
        summary: "بدون تب اصلاً؛ همه بخش‌ها زیر محتوا.",
        detail: "ساده‌ترین سفر.",
        pros: ["هیچ چیزی پنهان نمی‌شود"],
        cons: ["جزوهٔ با پیوست و نسخه‌های زیاد سنگین می‌شود", "لینک مستقیم به بخش سخت می‌شود"],
      },
      {
        id: "fewer-tabs",
        name: "۵ تب به‌جای ۷",
        summary: "محتوا، دریافت، نسخه‌ها، پرسش‌ها، پیشنهادها؛ بقیه داخل این‌ها.",
        detail: "تغییر کوچک‌تر.",
        pros: ["نزدیک به وضع موجود"],
        cons: ["هنوز تب‌های متعدد برای جامعهٔ ناآشنا", "نوار اقدام همیشه‌معلق همچنان ساخته نمی‌شود"],
      },
    ],
  },
  {
    id: "versions",
    section: 5,
    title: "نسخه‌ها، برای کسی که دیف نمی‌فهمد",
    question: "تاریخچهٔ نسخه‌ها چطور نمایش داده شود؟",
    why: "شفافیت (اصل ۲) لازم است، ولی دیفِ خطیِ خام برای دانش‌آموز بی‌معناست؛ «تاریخچه» خودش هم واژهٔ فنی‌گونه است.",
    options: [
      {
        id: "cards",
        name: "کارت‌های سادهٔ نسخه",
        tag: "پیشنهاد من",
        summary: "«نسخهٔ ۵ — «غلط فصل ۲ درست شد» — ۱۲ دی — نویسنده»؛ مقایسه فقط با انتخاب دو نسخه، با متنِ جابه‌جاشدهٔ رنگی نه دیفِ خام.",
        detail: "«نسخه» ذهنیت کتاب درسی است؛ هر کارت یک جواب ساده می‌دهد. نویسنده در محیط ویرایش دیفِ کامل خودش را دارد.",
        pros: ["برای خواننده فوراً قابل فهم", "شفافیت حفظ می‌شود (چه عوض شد، کی، چرا)"],
        cons: ["تفاوت‌های خیلی بزرگ ساده‌نمایی می‌شوند (دیاف کامل برای نویسنده می‌ماند)"],
      },
      {
        id: "raw-diff",
        name: "همان دیف، بازبرچسب‌گذاری",
        summary: "صفحهٔ فعلی می‌ماند؛ فقط «تاریخچه» می‌شود «نسخه‌ها».",
        detail: "کم‌هزینه.",
        pros: ["بدون کار جدید"],
        cons: ["دیفِ خطی برای دانش‌آموز بی‌معنا می‌ماند"],
      },
      {
        id: "counts-only",
        name: "فقط شمارندهٔ «تغییر کرد»",
        summary: "فقط «نسخهٔ ۵» با شمار خط‌ها؛ جزئیات پنهان.",
        detail: "سبک‌ترین.",
        pros: ["کم‌سروصدا"],
        cons: ["شفافیت اصل ۲ کم می‌شود؛ «چی عوض شد؟» بی‌جواب می‌ماند"],
      },
    ],
  },

  // ---------- section 6: اجرا ----------

  {
    id: "scope",
    section: 6,
    title: "ترتیب اجرا",
    question: "اولین موج چی باشد؟",
    why: "رفع دردهای اصلی (مسیر مشارکت + واژه‌ها + دریافت) مستقل از قفسه است و می‌تواند زود برود؛ قفسهٔ مبحث به فهرست مبحث‌ها نیاز دارد (از فصل‌های کتاب) که یک کار بوت‌استرپ است.",
    options: [
      {
        id: "waves",
        name: "دو موج",
        tag: "پیشنهاد من",
        summary: "موج ۱: دو دروازهٔ مشارکت + جدول واژه‌ها + دریافت PDF + بازچینی صفحهٔ جزوه + نسخه‌های کارتی. موج ۲: قفسهٔ مبحث + منتخب + آیکون‌های معنایی + مهلت خودکار پذیرش.",
        detail: "هر موج یک PR (یا چند PR کوچک هم‌فایل) با بازبینی مستقل؛ موج ۲ بعد از مهاجرت مبحث‌ها.",
        pros: [
          "سریع‌ترین دردها زود رفع می‌شوند",
          "قفسه با آرامش و با دادهٔ بوت‌استرپ درست ساخته می‌شود",
          "هر موج مستقلاً قابل تست و بازگشت است",
        ],
        cons: ["دو دور کار و بازبینی به‌جای یک"],
      },
      {
        id: "all-at-once",
        name: "همه با هم",
        summary: "کل بازطراحی در یک موج.",
        detail: "یک بار دردِ مهاجرت و تست.",
        pros: ["یک بار تغییر، همه‌چیز با هم"],
        cons: ["PR بی‌بازبینی و پرریسک", "اگر وسط اجرا چیزی عوض شود، جریمه‌اش گران است"],
      },
      {
        id: "participation-only",
        name: "فقط مشارکت و واژه‌ها",
        summary: "کوچک‌ترین موج؛ قفسه و دریافت بعداً.",
        detail: "دردِ مهم‌ترین ایراد فقط.",
        pros: ["کمترین حجم"],
        cons: ["«بهترین هر مبحث» هنوز جایی ندارد؛ دو دکمهٔ دانلود هم می‌ماند"],
      },
    ],
  },
];

const SECTION_TITLES: Record<number, { title: string; intro: string }> = {
  1: {
    title: "بخش ۱ — یافتن و دسته‌بندی",
    intro: "کارِ اولِ هر دانش‌آموز: «بهترین جزوهٔ این مبحث کجاست؟» امروز جوابش پنهان است؛ این بخش ساختاری می‌سازد که جواب همان اول دیده شود.",
  },
  2: {
    title: "بخش ۲ — مشارکت و بازنشر",
    intro: "مهم‌ترین ایراد تست: مسیر مشارکت گنگ است. این بخش مسیر را به کارهای واقعی می‌شکند: اصلاح کوچک، بازنویسی کامل، و پذیرش پیشنهاد.",
  },
  3: {
    title: "بخش ۳ — واژه‌ها",
    intro: "هر دکمه یک واژه است؛ واژهٔ غریبه یعنی دکمه‌ای که کسی نمی‌زند. جدول کامل «امروز ← بازطراحی» پایین همین بخش است.",
  },
  4: {
    title: "بخش ۴ — دریافت",
    intro: "دانش‌آموز یک چیز می‌خواهد: فایل برای خواندن. این بخش تک‌دکمه‌شدن را تصمیم می‌گیرد.",
  },
  5: {
    title: "بخش ۵ — صفحهٔ جزوه و نسخه‌ها",
    intro: "صفحهٔ ۷ تبی امروز بارِ ذهنی می‌سازد و مسیر مشارکت را پنهان می‌کند؛ این بخش بازچینی می‌کند.",
  },
  6: {
    title: "بخش ۶ — ترتیب اجرا",
    intro: "چقدر در نسخهٔ اول بیاید.",
  },
};

// ---------- word mapping table ----------

const WORD_ROWS: { today: string; after: string; why: string }[] = [
  { today: "فورک (کپی و بهبود)", after: "ساخت نسخهٔ خودم", why: "کاربر کارش را می‌گوید، نه اصطلاح فنی" },
  { today: "«(فورک)» در عنوان جزوه", after: "نشان «برگرفته از …»", why: "اعتبار مؤلف اصلی حفظ می‌شود؛ عنوان تمیز می‌ماند" },
  { today: "درخواست‌های ادغام", after: "پیشنهادهای اصلاح", why: "«ادغام» مفهوم دیتابیس است، نه کار کاربر" },
  { today: "پیشنهاد ادغام با نسخهٔ اصلی", after: "فرستادن پیشنهاد اصلاح به جزوهٔ اصلی", why: "مسیر مستقیم، بدون واسطهٔ فورک" },
  { today: "تأیید و ادغام / رد", after: "پذیرفتن / رد", why: "دو واژهٔ روزمره" },
  { today: "تاریخچه (دیفِ خطی)", after: "نسخه‌ها (کارت‌های ساده)", why: "«نسخه» ذهنیت کتاب درسی است" },
  { today: "مشارکت‌کنندگان (امتیاز خطی)", after: "نویسندگان و کمک‌کننده‌ها", why: "امتیازِ «خط محتوا» برای کاربر بی‌معناست؛ نام و نقش مهم است" },
  { today: "خلاصهٔ تغییرات («مثل پیام کامیت در گیت»)", after: "«چه عوض شد؟»", why: "متافور گیت حذف" },
  { today: "شعار «مثل گیت‌هاب، اما برای جزوه‌ها…»", after: "«بهترین جزوهٔ هر مبحث — ساختهٔ همه»", why: "وعدهٔ سرویس، نه الگوی فنی" },
  { today: "دو دکمهٔ دانلود PDF و HTML", after: "یک دکمهٔ «دریافت PDF»", why: "انتخاب بیهوده حذف (بخش ۴)" },
];

function WordTable() {
  return (
    <div className="mt-5 overflow-x-auto rounded-2xl border-2 border-edge bg-card">
      <table className="w-full min-w-[560px] border-collapse text-right text-[13px]">
        <thead>
          <tr className="border-b-2 border-edge text-[11px] font-black text-muted-foreground">
            <th className="px-3 py-2.5">امروز (تست شد)</th>
            <th className="px-3 py-2.5">بازطراحی</th>
            <th className="px-3 py-2.5">چرا</th>
          </tr>
        </thead>
        <tbody>
          {WORD_ROWS.map((row) => (
            <tr key={row.today} className="border-b border-border last:border-0">
              <td className="px-3 py-2.5 align-top text-muted-foreground">{row.today}</td>
              <td className="px-3 py-2.5 align-top font-black">{row.after}</td>
              <td className="px-3 py-2.5 align-top text-xs leading-6 text-muted-foreground">{row.why}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t-2 border-edge px-3 py-2.5 text-[11px] leading-6 text-muted-foreground">
        جدول نمونهٔ فرضی با واژه‌های واقعیِ کد امروز (نقل عین) و پیشنهاد جایگزین. بعد از انتخاب گزینهٔ واژه‌ها، همین جدول چک‌لیست پیاده‌سازی می‌شود.
      </p>
    </div>
  );
}

// ---------- tiny pieces ----------

function SectionHeading({ no, title, intro }: { no: number; title: string; intro: string }) {
  return (
    <div className="not-prose mb-5 mt-14 first:mt-0">
      <div className="mb-1 flex items-center gap-2 text-xs font-bold text-muted-foreground">
        <span className="rounded-sm border-2 border-edge bg-muted px-1.5 py-0.5 font-black">
          {faNumber(no)}
        </span>
        بخش
      </div>
      <h2 className="text-xl font-black sm:text-2xl">{title}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">{intro}</p>
    </div>
  );
}

function DimensionCard({
  dim,
  index,
  picked,
  onPick,
}: {
  dim: LabDimension;
  index: number;
  picked: string;
  onPick: (dimId: string, optionId: string) => void;
}) {
  return (
    <fieldset className="rounded-2xl border-2 border-edge bg-card p-4 sm:p-5">
      <legend className="sr-only">{dim.title}</legend>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-black sm:text-lg">
          {faNumber(index)} {dim.title}
        </h3>
      </div>
      <p className="text-sm font-bold text-foreground/90">{dim.question}</p>
      {dim.why && <p className="mt-1 text-xs leading-6 text-muted-foreground">چرا مهم است: {dim.why}</p>}
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        {dim.options.map((o) => {
          const selected = o.id === picked;
          return (
            <label
              key={o.id}
              className={cn(
                "block cursor-pointer rounded-xl border-2 p-4 transition-colors",
                selected
                  ? "border-[#dd614c] bg-[#dd614c]/5"
                  : "border-edge bg-background hover:border-foreground/30"
              )}
            >
              <input
                type="radio"
                name={dim.id}
                value={o.id}
                checked={selected}
                onChange={() => onPick(dim.id, o.id)}
                className="sr-only"
              />
              <div className="flex items-start justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-black">
                  {selected && (
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#dd614c] text-white">
                      <Check className="size-3.5" aria-hidden="true" />
                    </span>
                  )}
                  {o.name}
                </span>
                {o.tag && (
                  <span
                    className={cn(
                      "shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-black",
                      o.tag === "پیشنهاد من"
                        ? "border-[#dd614c]/40 bg-[#dd614c]/10 text-[#dd614c]"
                        : "border-border bg-muted text-muted-foreground"
                    )}
                  >
                    {o.tag}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[13px] leading-6">{o.summary}</p>
              <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{o.detail}</p>
              <div className="mt-3 grid gap-1 border-t border-border pt-2 text-xs leading-5 sm:grid-cols-2">
                <ul className="space-y-1">
                  {o.pros.map((p) => (
                    <li key={p} className="flex gap-1.5">
                      <span className="text-[#16A34A]">+</span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
                <ul className="space-y-1">
                  {o.cons.map((c) => (
                    <li key={c} className="flex gap-1.5">
                      <span className="text-danger">−</span>
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// ---------- mock: topic shelf ----------

const SHELF_OTHERS = [
  { name: "معادلهٔ درجه دوم — نسخهٔ خلاصه", note: "برای مرور شب امتحان، ۶ صفحه", meta: "★ ۴٫۵ · ۳۱۰ دریافت" },
  { name: "معادلهٔ درجه دوم با مثال‌های کنکور", note: "تمرکز روی تست‌های سال‌های اخیر", meta: "★ ۴٫۳ · ۲۱۰ دریافت" },
  { name: "جزوهٔ معلم: معادله و نامعادله (پیوست PDF)", note: "نسخهٔ اصلی معلم، بدون تغییر", meta: "★ ۴٫۰ · ۱۸۰ دریافت" },
];

function ShelfMock() {
  return (
    <div className="rounded-2xl border-2 border-edge bg-card p-4 sm:p-6">
      <p className="text-sm font-black">نمونهٔ صفحهٔ «مبحث» (فرضی — ساختار پیشنهادی)</p>
      {/* breadcrumb */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
        <span>دهم</span>
        <span aria-hidden="true">←</span>
        <span>ریاضی ۱</span>
        <span aria-hidden="true">←</span>
        <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-foreground">معادله و نامعادله</span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <h4 className="text-lg font-black">معادله و نامعادله</h4>
        <span className="text-[11px] font-bold text-muted-foreground">۸ جزوه در این مبحث · فرمول انتخاب «منتخب» باز است</span>
      </div>

      {/* featured */}
      <div className="mt-4 rounded-xl border-2 border-[#dd614c] bg-[#dd614c]/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 rounded-md border border-[#dd614c]/40 bg-[#dd614c]/10 px-2 py-0.5 text-[11px] font-black text-[#dd614c]">
            <ShieldCheck className="size-3.5" aria-hidden="true" /> منتخب این مبحث
          </span>
          <span className="text-[11px] font-bold text-muted-foreground">نسخهٔ ۵ · نویسنده: کوروش ک. · تأیید داوری: ۲ معلم</span>
        </div>
        <p className="mt-2 text-[15px] font-black">معادلهٔ درجه دوم — گام‌به‌گام با ۴۰ تمرین حل‌شده</p>
        <p className="mt-1 text-[12px] leading-6 text-muted-foreground">
          چرا منتخب شد: ★ ۴٫۸ از ۱۲ رأیِ بعد-از-خواندن · ۹۳۰ دریافت · «مفید بود» ۸۹٪ · نسخهٔ تازه (این ماه)
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm">
            <BookMarked className="size-3.5" aria-hidden="true" /> خواندن
          </Button>
          <Button size="sm" variant="outline">
            <FileDown className="size-3.5" aria-hidden="true" /> دریافت PDF
          </Button>
        </div>
      </div>

      {/* others */}
      <p className="mt-4 text-[11px] font-black text-muted-foreground">گزینه‌های دیگر همین مبحث</p>
      <ul className="mt-2 grid gap-2">
        {SHELF_OTHERS.map((o) => (
          <li key={o.name} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border-2 border-edge bg-background px-3 py-2.5">
            <span>
              <span className="block text-[13px] font-black">{o.name}</span>
              <span className="text-[11px] text-muted-foreground">{o.note}</span>
            </span>
            <span className="text-[11px] font-bold text-muted-foreground">{o.meta}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- mock: pamphlet page action bar ----------

function PamphletPageMock() {
  return (
    <div className="rounded-2xl border-2 border-edge bg-card p-4 sm:p-6">
      <p className="text-sm font-black">نمونهٔ بالای صفحهٔ جزوه (فرضی — نوار اقدام جدید)</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-black">
        <span className="rounded-md border border-[#dd614c]/40 bg-[#dd614c]/10 px-2 py-0.5 text-[#dd614c]">منتخب این مبحث</span>
        <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-muted-foreground">نسخهٔ ۵</span>
        <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-muted-foreground">ریاضی ۱ · دهم · معادله و نامعادله</span>
      </div>
      <p className="mt-2 text-[15px] font-black">معادلهٔ درجه دوم — گام‌به‌گام با ۴۰ تمرین حل‌شده</p>
      {/* action bar */}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm">
          <FileDown className="size-3.5" aria-hidden="true" /> دریافت PDF
        </Button>
        <Button size="sm" variant="outline">
          <PencilLine className="size-3.5" aria-hidden="true" /> پیشنهاد اصلاح
          <span className="rounded-full bg-[#dd614c]/10 px-1.5 text-[11px] font-black text-[#dd614c]">۲</span>
        </Button>
        <Button size="sm" variant="outline">
          <CopyPlus className="size-3.5" aria-hidden="true" /> ساخت نسخهٔ خودم
        </Button>
        <Button size="sm" variant="ghost">
          <BookMarked className="size-3.5" aria-hidden="true" /> کتابخانه
        </Button>
      </div>
      <p className="mt-2 text-[11px] leading-6 text-muted-foreground">
        یکی از دو دکمه را که زد، یک جملهٔ راهنما می‌آید: «اصلاح کوچک؟ با پیشنهاد اصلاح، نویسنده می‌خواندش.» / «می‌خواهی عمیق بازنویسی کنی؟ نسخهٔ مستقل خودت می‌شود و نام مؤلف اصل کنارش می‌ماند.»
      </p>
      {/* sections note */}
      <div className="mt-3 grid gap-2 text-[12px] sm:grid-cols-3">
        <div className="rounded-lg border-2 border-edge bg-background p-2.5">
          <p className="font-black">محتوا</p>
          <p className="text-[11px] text-muted-foreground">خواندن جزوه، بازخورد بعد از خواندن، پرسش و پاسخ</p>
        </div>
        <div className="rounded-lg border-2 border-edge bg-background p-2.5">
          <p className="font-black">دریافت</p>
          <p className="text-[11px] text-muted-foreground">PDF اصل یا ساخته‌شده + پیوست‌ها + سابقهٔ دریافت‌های تو</p>
        </div>
        <div className="rounded-lg border-2 border-edge bg-background p-2.5">
          <p className="font-black">نسخه‌ها</p>
          <p className="text-[11px] text-muted-foreground">کارت‌های ساده + پیشنهادهای اصلاح (پذیرفته و منتظر)</p>
        </div>
      </div>
    </div>
  );
}

// ---------- demo: suggestion flow (interactive) ----------

function SuggestionDemo() {
  const [step, setStep] = useState(0); // 0 متن | 1 نوشتن | 2 ثبت‌شده/نگاه نویسنده | 3 پذیرفته‌شده
  const [note, setNote] = useState("");

  function reset() {
    setStep(0);
    setNote("");
  }

  return (
    <div className="rounded-2xl border-2 border-edge bg-card p-4 sm:p-6">
      <h3 className="text-base font-black sm:text-lg">دِمو: مسیر «پیشنهاد اصلاح» (تعاملی)</h3>
      <p className="mt-1 text-xs leading-6 text-muted-foreground">
        بدون فورک، بدون درخواست ادغام. جریان را تا انتها کلیک کن — از نشان‌کردن متن تا نسخهٔ تازه.
      </p>

      <div className="relative mt-4 overflow-hidden rounded-xl border-2 border-edge bg-background p-4 sm:p-5">
        {/* step 0: mini reader */}
        {step === 0 && (
          <div>
            <p className="text-[11px] font-black text-muted-foreground">۱) متن موردنظرت را نشان بزن</p>
            <p className="mt-2 text-[13px] leading-7">
              برای حل معادلهٔ درجه دوم، ابتدا ریشه‌ها را پیدا می‌کنیم. فرمول کلی به شکل
              {" "}
              <span dir="ltr" className="rounded bg-muted px-1 font-bold">x = (-b ± √(b²-4ac)) / 2a</span>
              {" "}
              است.
            </p>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="mt-3 block w-full rounded-lg border-2 border-dashed border-[#dd614c]/60 bg-[#dd614c]/5 px-3 py-2.5 text-right text-[13px] leading-7 transition-colors hover:bg-[#dd614c]/10"
            >
              <span className="rounded bg-[#dd614c]/20 px-1 font-bold">«ریشه‌ها را پیدا می‌کنیم»</span>
              {" "}← نشان‌زده شد؛ برای پیشنهاد اصلاح بزن
            </button>
          </div>
        )}

        {/* step 1: write suggestion */}
        {step === 1 && (
          <div>
            <p className="text-[11px] font-black text-muted-foreground">۲) پیشنهادت را بنویس</p>
            <div className="mt-2 rounded-lg border-2 border-edge bg-card p-3">
              <p className="text-[11px] font-black text-muted-foreground">متن انتخاب‌شده:</p>
              <p className="mt-1 text-[13px]">«ریشه‌ها را پیدا می‌کنیم»</p>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="چه چیزی درست است؟ (مثلاً: «بهتر است بگوییم: با فاکتورکردن یا فرمول، دو ریشه به دست می‌آید.»)"
                className="mt-2 w-full resize-none rounded-lg border-2 border-edge bg-background p-2.5 text-[13px] leading-6 outline-none focus:border-[#dd614c]"
              />
              <p className="mt-1.5 text-[11px] text-muted-foreground">به‌جای متن، می‌شود عکس صفحه هم پیوست کرد (همان خط لولهٔ OCR).</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" disabled={note.trim().length < 5} onClick={() => setStep(2)}>
                <Send className="size-3.5" aria-hidden="true" /> فرستادن پیشنهاد
              </Button>
              <Button size="sm" variant="ghost" onClick={reset}>
                <RotateCcw className="size-3.5" aria-hidden="true" /> از اول
              </Button>
            </div>
          </div>
        )}

        {/* step 2: sent + author view */}
        {step === 2 && (
          <div>
            <p className="flex items-center gap-2 text-sm font-black text-[#16A34A]">
              <Check className="size-4" aria-hidden="true" /> پیشنهاد تو ثبت شد
            </p>
            <p className="mt-1 text-[13px]">
              حالا نگاهِ نویسندهٔ جزوه (کوروش ک.) — همین‌جا می‌بیندش:
            </p>
            <div className="mt-3 rounded-lg border-2 border-edge bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-black text-muted-foreground">پیشنهاد اصلاح · فرستنده: تو · نسخهٔ مبنا: ۵</p>
                <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[10px] font-black text-muted-foreground">مهلت نویسنده: ۱۴ روز</span>
              </div>
              <p className="mt-2 text-[13px]">
                <span className="text-danger line-through">ریشه‌ها را پیدا می‌کنیم</span>
                {" "}
                <span className="font-bold text-[#16A34A]">با فاکتورکردن یا فرمول، دو ریشه به دست می‌آید</span>
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => setStep(3)}>
                  <Check className="size-3.5" aria-hidden="true" /> پذیرفتن
                </Button>
                <Button size="sm" variant="outline">
                  <X className="size-3.5" aria-hidden="true" /> رد
                </Button>
              </div>
            </div>
            <Button size="sm" variant="ghost" className="mt-3" onClick={reset}>
              <RotateCcw className="size-3.5" aria-hidden="true" /> از اول
            </Button>
          </div>
        )}

        {/* step 3: accepted → new version */}
        {step === 3 && (
          <div>
            <p className="flex items-center gap-2 text-sm font-black text-[#16A34A]">
              <Check className="size-4" aria-hidden="true" /> پذیرفته شد — نسخهٔ ۶ ثبت شد
            </p>
            <ul className="mt-2 space-y-1.5 text-[13px] leading-7">
              <li className="flex gap-2 rounded-lg border-2 border-edge bg-card px-3 py-2">
                <span className="font-black">نسخهٔ ۶</span>
                <span className="text-muted-foreground">«ریشه‌ها: فاکتورکردن یا فرمول» — پیشنهاد از سوی تو، پذیرفته از کوروش ک. · امروز</span>
              </li>
              <li className="text-[12px] text-muted-foreground">
                اگر نویسنده ۱۴ روز سکوت می‌کرد، رأی جامعه همین پیشنهاد را اعمال می‌کرد و نسخه برچسب «خودکار» می‌خورد — همان قاعدهٔ «نمی‌دانم».
              </li>
              <li className="text-[12px] text-muted-foreground">
                نام تو در «نویسندگان و کمک‌کننده‌ها»ی همین جزوه می‌نشیند.
              </li>
            </ul>
            <Button size="sm" variant="ghost" className="mt-3" onClick={reset}>
              <RotateCcw className="size-3.5" aria-hidden="true" /> از اول
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- main view ----------

const STORY_STEPS = [
  "دانش‌آموز از خانه شروع می‌کند: «دهم ← ریاضی ← معادله و نامعادله» — صفحهٔ مبحث جلوی اوست.",
  "بالای قفسه، جزوهٔ «منتخب» با فرمولِ باز و نشان داوری؛ زیرش گزینه‌های دیگر با یک خط تفاوت.",
  "جزوه را می‌خواند؛ دکمهٔ اصلی بالای صفحه: «دریافت PDF». HTML در صفحه نیست.",
  "ایرادی دید؟ «پیشنهاد اصلاح»: متن را نشان می‌زند، پیشنهادش را می‌نویسد — بدون فورک، بدون درخواست ادغام.",
  "معلمی می‌خواهد عمیق بازنویسی کند؟ «ساخت نسخهٔ خودم»: جزوهٔ مستقل با نشان «برگرفته از …»؛ اگر خواست، از همان‌جا پیشنهادش را به اصل فرستاد.",
  "نویسنده پیشنهاد را می‌بیند: پذیرفتن یا رد. ۱۴ روز سکوت = اعمال با رأی جامعه و برچسب «خودکار».",
  "هر پذیرش، نسخهٔ تازه می‌سازد؛ «نسخه‌ها» با زبان ساده می‌گوید چه عوض شد و نام کدام کمک‌کننده کنارش است.",
];

const PAIN_TODAY = [
  "برای اصلاح یک غلط تایپی: فورک ← ویرایش ← پیشنهاد ادغام ← تأیید نویسنده — چهار گام و سه واژهٔ غریبه.",
  "واژه‌های پرکاربرد غریبه‌اند: «فورک»، «ادغام»، و متافورهای «مثل گیت‌هاب» / «مثل پیام کامیت در گیت» روی صفحه‌ها.",
  "دو دکمهٔ «دانلود PDF» و «دانلود HTML» همیشه کنار هم‌اند — انتخاب بیهوده برای کسی که فقط می‌خواهد درس بخواند.",
  "۷ تب روی صفحهٔ جزوه؛ مسیر مشارکت پشت تب هفتم پنهان است و «بهترینِ هر مبحث» ابزاری وجود ندارد.",
];

export function LabView() {
  const { toast } = useToast();
  const defaults = useMemo(() => {
    const m: Record<string, string> = {};
    for (const d of DIMENSIONS) {
      m[d.id] = (d.options.find((o) => o.tag === "پیشنهاد من") ?? d.options[0]).id;
    }
    return m;
  }, []);
  const [picks, setPicks] = useState<Record<string, string>>(defaults);

  function pick(dimId: string, optionId: string) {
    setPicks((p) => ({ ...p, [dimId]: optionId }));
  }

  function summaryText(): string {
    const lines = ["انتخاب‌های من برای بازطراحی سرویس جزوه:"];
    DIMENSIONS.forEach((d, i) => {
      const o = d.options.find((op) => op.id === picks[d.id]);
      lines.push(`${faNumber(i + 1)}. ${d.title} ← ${o?.name ?? "—"}`);
    });
    return lines.join("\n");
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summaryText());
      toast({ title: "خلاصهٔ انتخاب‌ها کپی شد", description: "همین متن را در چت برایم بفرست تا کار شروع شود." });
    } catch {
      toast({ title: "کپی نشد", description: summaryText(), duration: 15000 });
    }
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
        {/* header */}
        <header>
          <p className="text-xs font-black text-muted-foreground">
            لابراتوار مُنت‌آموز — بازطراحی سرویس جزوه (هیچ‌چیزِ این صفحه هنوز روی کد یا دیتابیس اعمال نشده)
          </p>
          <h1 className="mt-2 text-2xl font-black leading-snug sm:text-3xl">
            بازطراحی سرویس جزوه: از «فورک و درخواست ادغام» به «قفسهٔ مبحث و پیشنهاد اصلاح»
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
            جامعهٔ ما دانش‌آموز و معلم مدرسه است، نه گیت‌کار. سازوکارِ گیت‌مانندِ فعلی (فورک، ویرایش، بازنشر، پیشنهاد ادغام) برای این جامعه گیج‌کننده بود — و واژه‌هایش هم. این صفحه کل سرویس را دوباره طراحی کرده: برای هر امکان چند گزینه آورده‌ام با سود و زیانِ هرکدام؛ یکی را انتخاب کن، آخرِ صفحه هم دکمهٔ کپیِ خلاصه است. گزینه‌های پیشنهادی من از قبل انتخاب شده‌اند و همه را می‌توانی عوض کنی.
          </p>
        </header>

        {/* where we stand */}
        <div className="mt-8 rounded-2xl border-2 border-edge bg-card p-4 sm:p-6">
          <h2 className="text-lg font-black">امروز کجا ایستاده‌ایم (خلاصهٔ تست)</h2>
          <ul className="mt-3 grid gap-2 text-[13px] leading-7 sm:grid-cols-2">
            {PAIN_TODAY.map((p, i) => (
              <li key={i} className="flex gap-2 rounded-xl border-2 border-edge bg-background p-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-black">
                  {faNumber(i + 1)}
                </span>
                <span>{p}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-6 text-muted-foreground">
            پژوهش کد: هیچ گیت واقعی در کار نیست (فورک/ادغام ردیف‌های دیتابیس‌اند) — پس این بازطراحی روی همان مدل ممکن است؛ مفهوم‌ها را از کاربر می‌گیریم، نه از کد.
          </p>
        </div>

        {/* story */}
        <div className="mt-8 rounded-2xl border-2 border-edge bg-card p-4 sm:p-6">
          <h2 className="text-lg font-black">سازِ کار بازطراحی‌شده در یک نگاه (ترکیب پیشنهادی)</h2>
          <ol className="mt-3 grid gap-2 text-[13px] leading-7 sm:grid-cols-2">
            {STORY_STEPS.map((s, i) => (
              <li key={i} className="flex gap-2 rounded-xl border-2 border-edge bg-background p-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#dd614c] text-[11px] font-black text-white">
                  {faNumber(i + 1)}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4 grid items-start gap-4 xl:grid-cols-2">
            <ShelfMock />
            <div className="grid gap-4">
              <PamphletPageMock />
            </div>
          </div>
        </div>

        {/* suggestion demo */}
        <div className="mt-6">
          <SuggestionDemo />
        </div>

        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_300px]">
          {/* main column */}
          <div className="min-w-0 space-y-10">
            {([1, 2, 3, 4, 5, 6] as const).map((sectionNo) => (
              <section key={sectionNo}>
                <SectionHeading
                  no={sectionNo}
                  title={SECTION_TITLES[sectionNo].title}
                  intro={SECTION_TITLES[sectionNo].intro}
                />
                <div className="space-y-5">
                  {DIMENSIONS.filter((d) => d.section === sectionNo).map((d) => (
                    <DimensionCard
                      key={d.id}
                      dim={d}
                      index={DIMENSIONS.indexOf(d) + 1}
                      picked={picks[d.id]}
                      onPick={pick}
                    />
                  ))}
                </div>
                {sectionNo === 3 && <WordTable />}
                {sectionNo === 2 && (
                  <p className="mt-4 rounded-xl border-2 border-dashed border-edge bg-muted/40 p-3 text-xs leading-6 text-muted-foreground">
                    یادآوری: دِموی «پیشنهاد اصلاح» بالای همین صفحه، ترکیبِ پیشنهادی این بخش‌ها را به‌صورت زنده نشان می‌دهد.
                  </p>
                )}
              </section>
            ))}

            {/* under the hood */}
            <section>
              <SectionHeading
                no={7}
                title="چه چیزی زیر پوست عوض می‌شود (بعد از تأیید تو)"
                intro="خلاصهٔ فنی؛ جزئیات در ADR و PR می‌آید."
              />
              <div className="space-y-3 text-[13px] leading-7">
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">دیتابیس (Prisma + SQLite)</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>قفسهٔ مبحث: جدول مبحث (از فصل‌های کتاب؛ ترکیب پایه+درس+مبحث) و پیوند جزوه‌ها؛ مدل Pamphlet عوض نمی‌شود.</li>
                    <li>«پیشنهاد اصلاح»: مدل جدید (یا بازتعریف MergeRequest) با وضعیت‌های در-انتظار ← پذیرفته/رد/منقضی و مهلت.</li>
                    <li>«ساخت نسخهٔ خودم» همان فورک فعلی است؛ فقط نشانِ «برگرفته از …» جای «(فورک)» در عنوان می‌نشیند.</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">ADRها</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>ADR بازطراحیِ مفهومی سرویس جزوه (این سند، پس از انتخاب‌های تو).</li>
                    <li>بازنگری بخش خروجی HTML در ADR-0023 (اگر «فقط PDF» انتخاب شود)؛ گسترش قاعدهٔ مهلت خودکار ADR-0026 به پذیرش پیشنهاد.</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">رابط کاربری</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>صفحهٔ مبحث جدید؛ خانه با مسیر سه‌سطحی و قفسه‌ها.</li>
                    <li>نوار اقدام و بازچینی صفحهٔ جزوه (تب ۷ ← ۳)؛ کارت‌های نسخه؛ جدول واژه‌ها روی همهٔ متن‌ها؛ شعار جدید خانه.</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">بدون تغییر (عمداً)</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>مدل نسخه و تأیید نویسنده (PD-0001 Q1)، پیوست‌ها، خط لولهٔ OCR، کتابخانهٔ شخصی، پرسش‌وپاسخ، بازخورد بعد از خواندن.</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">تست و فرایند</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>واحد: امتیاز منتخب، مهلت خودکار، نگاشت مشارکت. یکپارچگی: ثبت/پذیرش/رد/منقضی‌شدن پیشنهاد.</li>
                    <li>E2E: دو دروازه از صفحهٔ جزوه + دریافت PDF؛ بازنویسی fork-mr.spec.ts؛ گیت‌های ۳۹۰/۱۴۴۰ پیکسل.</li>
                    <li>مسیر همیشگی: شاخهٔ جدا، commitها، PR، بازبینی مستقل، ادغام؛ مستندات هم‌ست (PROJECT_STATUS و TESTING).</li>
                  </ul>
                </div>
              </div>
            </section>
          </div>

          {/* summary aside */}
          <aside className="self-start lg:sticky lg:top-6">
            <div className="rounded-2xl border-2 border-edge bg-card p-4">
              <p className="text-sm font-black">جمع‌بندی انتخاب‌های تو</p>
              <ul className="mt-3 space-y-2.5 text-[12px] leading-5">
                {DIMENSIONS.map((d, i) => {
                  const o = d.options.find((op) => op.id === picks[d.id]);
                  return (
                    <li key={d.id} className="flex gap-2">
                      <span className="font-black text-[#dd614c]">{faNumber(i + 1)}.</span>
                      <span>
                        <span className="block font-bold">{o?.name}</span>
                        <span className="text-muted-foreground">{d.title}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Button className="mt-4 w-full" onClick={copySummary}>
                <Copy className="size-4" aria-hidden="true" /> کپی خلاصهٔ انتخاب‌ها
              </Button>
              <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                خلاصه را در چت بفرست؛ از همان انتخاب‌ها موج ۱ را می‌سازم: ADR، مهاجرت دیتابیس، API و رابط کاربری، تست‌ها و PR با بازبینی مستقل.
              </p>
            </div>
          </aside>
        </div>

        <footer className="mt-10 border-t-2 border-edge pt-4 text-xs text-muted-foreground">
          صفحهٔ پیش‌نمایش است؛ ایندکس نمی‌شود و هیچ داده‌ای از دیتابیس واقعی نمی‌خواند. نمونه‌های عددی داخل پیش‌نمایش‌ها فرضی‌اند.
        </footer>
      </div>
    </div>
  );
}
