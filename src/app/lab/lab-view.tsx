"use client";

// Lab page (presentation only): design proposals for
// 1) the «نمی‌دانم — جامعه تصمیم بگیرد» option in the pamphlet upload form, and
// 2) the post-reading micro-feedback service that lets the community resolve
//    those unknowns. Nothing here touches the real DB or API — the owner picks
//    one option per dimension, then the change is implemented on a branch.

import { Check, Copy, RotateCcw, X } from "lucide-react";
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
  section: number; // 1: نمی‌دانم | 2: بازخورد | 3: اجرا
  title: string;
  question: string;
  why?: string;
  options: LabOption[];
}

const DIMENSIONS: LabDimension[] = [
  {
    id: "fields",
    section: 1,
    title: "کدام فیلدها گزینهٔ «نمی‌دانم» بگیرند؟",
    question: "در فرم آپلود، کدام فیلدها می‌توانند خالی با برچسب «نمی‌دانم» منتشر شوند؟",
    why: "هر فیلد اجباری که آپلودکننده واقعاً نمی‌داند، یا حدسِ غلط ثبت می‌شود (جزوه در فیلتر غلط گم می‌شود) یا کل آپلود رد می‌شود.",
    options: [
      {
        id: "subject-only",
        name: "فقط درس",
        tag: "مینیمال",
        summary: "فقط ستون درس می‌تواند «نمی‌دانم» بماند؛ بقیهٔ فیلدها اجباری می‌مانند.",
        detail: "اشتباه رایجِ تایپیست‌ها، ندانستنِ درس است؛ سطح و روش معمولاً از خود محتوا قابل حدس‌اند.",
        pros: ["کمترین تغییر و کمترین ریسک", "فیلتر درس همان‌جا گره می‌خورد"],
        cons: ["سطح یا روشِ غلط همچنان بی‌راهنما می‌ماند", "بازخورد جامعه برای بقیهٔ فیلدها جایی ندارد"],
      },
      {
        id: "three-columns",
        name: "درس + روش تدریس + سطح دشواری",
        tag: "پیشنهاد من",
        summary: "سه ستون دسته‌بندی که هویت جزوه را می‌سازند، هر سه «قابل‌رهاشدن» می‌شوند.",
        detail: "پایه و مقطع اجباری می‌مانند: یافتن جزوه به پایه سنجاق است و جزوهٔ بی‌پایه در هیچ مسیر منظم پیدا نمی‌شود. فصل از الان اختیاری است و «نمی‌دانم»ش همان خالی می‌شود. یعنی گزینهٔ «نمی‌دانم» فقط برای فیلدهایی است که حدسِ غلطشان گران تمام می‌شود.",
        pros: [
          "همهٔ چیزی که بازخورد می‌تواند اصلاح کند، از روز اول قابل رهاشدن است",
          "مکانیزم «تصمیم جامعه» برای هر سه فیلد یکی می‌شود",
        ],
        cons: ["فرم آپلود سه حالت جدید می‌گیرد", "در شروع، تعداد جزوه‌های بی‌دسته دیده می‌شود"],
      },
      {
        id: "all-except-stage",
        name: "همه به‌جز مقطع (پایه هم اختیاری)",
        tag: "آزادی کامل",
        summary: "حتی پایه هم می‌تواند «نمی‌دانم» بماند؛ مقطع از خود پایه استخراج می‌شود.",
        detail: "برای پلتفرمی که هیچ آپلودی نباید رد شود درست است؛ ولی جزوهٔ بی‌پایه جز با جستجوی عنوان پیدا نمی‌شود و آمار فیلترها را می‌شکند.",
        pros: ["هیچ آپلودی به‌خاطر فرم رد نمی‌شود", "نرم‌ترین ورودی برای تایپیست تازه‌کار"],
        cons: ["جزوه‌های بی‌پایه عملاً بی‌مخاطب می‌شوند", "فیلتر و دسته‌بندی باید دو «ناشناخته» را هم‌زمان هندل کند"],
      },
    ],
  },
  {
    id: "storage",
    section: 1,
    title: "«نمی‌دانم» در دیتابیس چطور ذخیره شود؟",
    question: "به‌روزرسانی دیتابیس به چه شکلی باشد؟",
    why: "شکل ذخیره، اعتبارسنجی، فیلتر و آمار را شکل می‌دهد؛ بعداً عوض‌کردنش گران است.",
    options: [
      {
        id: "nullable",
        name: "ستون‌های nullable",
        tag: "پیشنهاد من",
        summary: "subject و teachingMethod و difficulty می‌شوند nullable و مقدار خالی یعنی «نمی‌دانم».",
        detail: "یک مهاجرت سادهٔ SQLite؛ برچسب و رفتارِ نمایش از constants می‌آید. اعتبارسنجی API این سه فیلد را اختیاری می‌کند و همهٔ محل‌های گروه‌بندی null-aware می‌شوند.",
        pros: ["معناشناسی صاف: خالی = نامعلوم", "کوئری‌های جمعی بدون رشتهٔ جادویی", "سازگار با مسیر آیندهٔ PostgreSQL"],
        cons: ["هر مصرف‌کنندهٔ این ستون‌ها (کارت، فیلتر، آمار، خروجی) باید حالت خالی را هندل کند"],
      },
      {
        id: "sentinel",
        name: "مقدار نگهبان در همان ستون",
        summary: "رشتهٔ ثابتی مثل «نمی‌دانم» داخل همان ستون ذخیره می‌شود.",
        detail: "نوع ستون‌ها عوض نمی‌شود؛ ولی این مقدار باید در اعتبارسنجی، فیلترها، استایل‌ها و آمار استثنا بخورد.",
        pros: ["مهاجرت نمی‌خواهد", "تغییر عملاً فقط در constants و فرم است"],
        cons: ["مقدار جادویی به همه‌جا نشت می‌کند", "خالیِ واقعی و «نمی‌دانم» دو مفهوم نمی‌شوند؛ جداسازی بعدی گران است"],
      },
      {
        id: "separate-table",
        name: "جدول جدا برای فیلدهای نامعلوم",
        summary: "جدولی مثل UnknownField(جزوه، فیلد) کنار ستون‌ها.",
        detail: "جدا و تمیز؛ ولی برای سه فیلد، دو منبع حقیقت (ستون و جدول) باید همیشه با هم خوانده شوند.",
        pros: ["ستون‌های اصلی دست‌نخورده می‌مانند", "بعداً افزودن فیلد تازه ساده است"],
        cons: ["هر خواندنی یک join بیشتر", "ریسک ناسازگاری ستون و جدول"],
      },
    ],
  },
  {
    id: "visibility",
    section: 1,
    title: "جزوهٔ بی‌درس کجا دیده شود؟",
    question: "جزوه‌ای که دسته‌بندی‌اش «نمی‌دانم» است در سایت چطور نمایش داده شود؟",
    why: "قانون ما: نه گم شود، نه قفل شود. جزوهٔ منتشرشده حق دارد خواننده بیابد، چون بدون خواننده رأیی هم نمی‌آید.",
    options: [
      {
        id: "inline-label",
        name: "همان لیست‌ها + برچسب + فیلتر ویژه",
        tag: "پیشنهاد من",
        summary: "جزوه در گروه «همه» می‌آید، روی کارتش برچسب «؟ جامعه تصمیم می‌گیرد» می‌نشیند و فیلتر ویژهٔ «در انتظار تشخیص جامعه» اضافه می‌شود.",
        detail: "وقتی کاربر روی درسِ مشخصی فیلتر می‌کند، جزوه‌های بی‌درس نمی‌آیند (دروغ نمی‌گوییم)؛ ولی برچسب و فیلتر ویژه، داوطلبِ تصمیم‌گیری را به سمتشان می‌برد.",
        pros: ["نمایش یعنی شانس جمع‌آوری بازخورد", "شفاف است و با جستجوی عنوان پیدا می‌شود"],
        cons: ["کارت‌های برچسب‌دار، لیست را کم‌کم شلوغ می‌کنند (برای همین نمایش‌شان کم‌رنگ می‌شود)"],
      },
      {
        id: "separate-page",
        name: "صفحهٔ ویژهٔ جدا",
        summary: "جزوه‌های نامعلوم فقط در صفحهٔ «نیازمند تشخیص جامعه» می‌روند.",
        detail: "لیست اصلی تمیز می‌ماند و صفِ کارِ داوطلب‌ها مشخص است.",
        pros: ["صف متمرکز برای داوطلب‌ها", "لیست اصلی بی‌برچسب می‌ماند"],
        cons: ["جزوه از جریان اصلی حذف می‌شود؛ کم‌خوانی یعنی رأی کمتر یعنی تصمیم دیرتر"],
      },
      {
        id: "hidden",
        name: "مخفی تا حل شود",
        summary: "جزوه تا تعیین فیلدها برای عمومی دیده نمی‌شود.",
        detail: "تمیزترین نمایش، بدترین بازخورد: خواننده‌ای که نمی‌بیند رأی نمی‌دهد و جزوه‌ها انبار می‌شوند.",
        pros: ["لیست همیشه کامل‌دسته است"],
        cons: ["خلاف اصل آزادی دسترسی؛ جزوهٔ خوب گم می‌شود"],
      },
    ],
  },
  {
    id: "resolution",
    section: 1,
    title: "جامعه چطور نهایی‌اش کند؟",
    question: "وقتی رأی‌ها به آستانه رسید، مقدار قطعی به چه شکلی اعمال شود؟",
    why: "تصمیم باید هم قابل‌اعتماد باشد، هم مالکیتِ نویسنده را بی‌صدا دور نزند.",
    options: [
      {
        id: "auto-majority",
        name: "خودکار با اکثریت",
        summary: "آستانه (مثلاً ۱۰ رأی معتبر) و اکثریت (۶۰٪ به بالا) که رسید، مقدار همان لحظه عوض می‌شود.",
        detail: "سریع و بی‌معطلی؛ ولی نویسنده ممکن است با انتخاب دیگران غافلگیر شود.",
        pros: ["بدون معطلی و بدون کار دستی", "مقیاس‌پذیر"],
        cons: ["مالکیت نویسنده بی‌صدا دور زده می‌شود", "در جزوه‌های کم‌خوان، رأیِ کم تبدیل به تصمیم می‌شود"],
      },
      {
        id: "author-with-deadline",
        name: "پیشنهاد به نویسنده + مهلت خودکار",
        tag: "پیشنهاد من",
        summary: "آستانه که پر شد، به نویسنده اعلان می‌رود: «جامعه می‌گوید این جزوه حسابانه (۸۵٪)؛ تأیید می‌کنی؟» تأیید یعنی اعمال فوری؛ ۱۴ روز بی‌پاسخی یعنی اعمال خودکار با ثبت در تاریخچه.",
        detail: "همین مکانیزم برای اصلاح سطح و روشِ جزوه‌های معمولی هم کار می‌کند؛ یعنی بعداً مسیرِ «هر فیلد در معرض بازخورد» باز می‌ماند و یک سازوکار برای همه کافی است.",
        pros: [
          "هم‌خوان با اصل مالکیت فکری و جامعه‌محوری",
          "قفل نمی‌شود: مهلت خودکار، پادزهر سکوتِ نویسنده است",
        ],
        cons: ["هم اعلان می‌خواهد هم پیمایشِ مهلت‌دار", "نویسندهٔ بی‌پاسخ، تا ۱۴ روز برچسب را روی جزوه نگاه می‌دارد"],
      },
      {
        id: "admin-queue",
        name: "صف ادمین",
        summary: "آستانه که رسید، به صف تأیید ادمین می‌رود؛ هیچ تغییر خودکاری نیست.",
        detail: "کنترل کامل، سرعت کم.",
        pros: ["کنترل و ممیزی ساده"],
        cons: ["متمرکز؛ خلاف اصل داوری جمعی", "با رشد سایت تنگنا می‌شود"],
      },
    ],
  },

  // ---------- section 2: post-reading feedback ----------

  {
    id: "unit",
    section: 2,
    title: "واحد بازخورد چی باشد؟",
    question: "خواننده به چه چیزی رأی می‌دهد: کل جزوه، نسخه، یا فصل؟",
    why: "به چه چیزی رأی می‌دهیم؛ آمارِ جمع‌شدنی به همین بستگی دارد.",
    options: [
      {
        id: "pamphlet",
        name: "به‌ازای جزوه",
        tag: "پیشنهاد من",
        summary: "رأی روی کل جزوه ثبت می‌شود؛ آمار همیشه جمع است.",
        detail: "سؤال‌ها دربارهٔ هویت و کمک‌بودن کل جزوه است، نه متغیرهای هر نسخه؛ تاریخچهٔ نسخه‌ها خودش مسیر تغییر را نشان می‌دهد.",
        pros: ["آمار زود جمع می‌شود و تصمیم جامعه زود می‌رسد", "مدل و کوئری ساده"],
        cons: ["بهبودِ نسخهٔ تازه جداگانه حساب نمی‌شود"],
      },
      {
        id: "version",
        name: "به‌ازای نسخه",
        summary: "هر نسخه آمار خودش را دارد.",
        detail: "مثلاً «نسخهٔ ۳ بهتر شد» دقیق ثبت می‌شود.",
        pros: ["دقیق؛ اثر ویرایش‌ها مستقیماً دیده می‌شود"],
        cons: ["هر نسخه از صفر شروع می‌کند؛ جزوه‌های پرنسخه هرگز به آستانه نمی‌رسند"],
      },
      {
        id: "chapter",
        name: "به‌ازای فصل یا بخش",
        summary: "رأی روی هر بخش جدا ثبت می‌شود.",
        detail: "برای جزوهٔ مرجع دویست‌صفحه‌ای معنی‌دار است؛ ولی هر سلول کم‌رأی می‌ماند.",
        pros: ["پردانه‌ترین تصویر"],
        cons: ["کم‌رأیی سلول‌ها؛ پیاده‌سازی سنگین (اتصال به بخش‌های محتوا)"],
      },
    ],
  },
  {
    id: "timing",
    section: 2,
    title: "کِی سؤال بپرسیم؟",
    question: "دعوت به بازخورد کجا و کِی ظاهر شود؟",
    why: "مزاحمتِ کم = پاسخ بیشتر؛ ولی اگر هیچ‌وقت نپرسیم، هیچ‌کس رأی نمی‌دهد.",
    options: [
      {
        id: "end-only",
        name: "فقط در انتهای محتوا",
        summary: "کارت وقتی ظاهر می‌شود که کاربر به انتهای متن رسیده باشد.",
        detail: "کم‌مزاحم‌ترین حالت؛ فقط خوانندهٔ واقعی می‌بیندش.",
        pros: ["کیفیت پاسخ‌ها بالا"],
        cons: ["خوانندهٔ مرجع که وسط جزوه از کتابخانه باز می‌کند و می‌بندد، کمتر به انتها می‌رسد"],
      },
      {
        id: "end-plus-invite",
        name: "کارت پایان + دعوت نرم",
        tag: "پیشنهاد من",
        summary: "کارت همیشه آخر محتوا هست؛ علاوه بر آن، بعد از حدود ۲ دقیقه مطالعه یک دعوت کوچک پایین صفحه می‌آید.",
        detail: "هر جزوه حداکثر یک دعوت تا ثبت یا رد؛ بعد از رد، دیگر مزاحم نمی‌شود. کارت پایانی هم سر جایش می‌ماند.",
        pros: ["هم خوانندهٔ کامل رأی می‌دهد هم خوانندهٔ مرجع", "دعوت قابل‌رد است و مزاحم دائمی نیست"],
        cons: ["یک حالتِ دعوت اضافه برای مدیریت"],
      },
      {
        id: "on-exit",
        name: "پس از خروج از صفحه",
        summary: "با ترک جزوه، برگهٔ پایین صفحه باز می‌شود.",
        detail: "آمار خوبی می‌گیرد ولی تجربهٔ خروج را خراب می‌کند؛ در حالت نصب‌شده هم رویدادِ خروج همه‌جا قابل‌اتکا نیست.",
        pros: ["هیچ‌کس وسط مطالعه مزاحم نمی‌شود"],
        cons: ["ریسک آزار؛ رویداد خروج همه‌جا قابل‌اتکا نیست"],
      },
    ],
  },
  {
    id: "questions",
    section: 2,
    title: "بستهٔ سؤال‌ها",
    question: "چند سؤال از خواننده بپرسیم؟",
    why: "سؤال‌ها در کد تعریف می‌شوند (نه رکورد دیتابیس)، پس اصلاحشان مهاجرت نمی‌خواهد؛ انتخابِ این بخش یعنی چقدر بپرسیم.",
    options: [
      {
        id: "single",
        name: "تک‌سؤالی",
        summary: "فقط «این جزوه کمکت کرد؟» با دو دکمهٔ بله و نه.",
        detail: "کمترین اصطکاک، بیشترین پاسخ.",
        pros: ["سریع‌ترین پاسخ‌دهی"],
        cons: ["درس و سطح را هرگز تصحیح نمی‌کند؛ «نمی‌دانم» بدون راه‌حل می‌ماند"],
      },
      {
        id: "two-step",
        name: "دو گام + اختیاری",
        tag: "پیشنهاد من",
        summary: "گام ۱: «کمکت کرد؟» گام ۲ (فقط در صورت نیاز): «واقعاً مال کدوم درسه؟» گام ۳ اختیاری پشت «بیشتر بگو».",
        detail: "گام ۲ فقط وقتی باز می‌شود که جزوه فیلد «نمی‌دانم» دارد، یا رأی‌ها با مقدار ثبت‌شده در تناقض‌اند. گام ۳: «سطحش برای تو چطور بود؟» (آسون‌تر، همین‌طور، سخت‌تر) و «ایرادش چی بود؟» (غلط تایپی، فرمول یا متن غلط، ناقصه، عکس‌ها خرابن، قدیمیه، بی‌ایراد).",
        pros: [
          "حداقل پرسش برای همه؛ عمق فقط برای کسی که می‌خواهد",
          "گام ۲ دقیقاً همان چیزی است که «نمی‌دانم» را حل می‌کند",
        ],
        cons: ["دادهٔ گام ۳ از بقیه کمتر می‌آید"],
      },
      {
        id: "full",
        name: "بستهٔ کامل",
        summary: "هر سه گام برای هر جزوه، همیشه.",
        detail: "دادهٔ پخته برای همه؛ ولی پاسخ‌دهی کم می‌شود و جزوه‌های معمولی هم معطل سؤال‌های بی‌نیاز می‌شوند.",
        pros: ["بیشترین داده از هر رأی"],
        cons: ["سؤالِ بی‌نیاز، پاسخ‌دهنده را می‌خُرد"],
      },
    ],
  },
  {
    id: "model",
    section: 2,
    title: "مدل دادهٔ بازخورد",
    question: "رأی‌ها در دیتابیس به چه شکلی ذخیره شوند؟",
    why: "شکل جدول، هزینهٔ جمع‌کردن آمار و مسیر سؤال‌های آینده را تعیین می‌کند.",
    options: [
      {
        id: "per-question",
        name: "ردیف به‌ازای هر سؤال",
        tag: "پیشنهاد من",
        summary: "جدول PamphletFeedback با ستون‌های جزوه، کاربر، کلیدِ سؤال و مقدار؛ هر سؤال یک ردیفِ قابل‌ویرایش.",
        detail: "یکتای (جزوه، کاربر، کلیدِ سؤال)؛ مقدار رشتهٔ JSON است (تک‌انتخاب یا چندانتخاب). جمع‌کردن آمار با groupBy مستقیم است و سؤال تازه فقط یعنی کلید جدید در کد.",
        pros: ["رأیِ قابل‌ویرایش بدون دردسر", "استعلام جمعی گروهی و ارزان", "سؤال تازه = کد، نه مهاجرت دیتا"],
        cons: ["به‌ازای هر کاربر چند ردیف"],
      },
      {
        id: "per-user",
        name: "ردیف به‌ازای هر کاربر و جزوه",
        summary: "کل پاسخ‌های یک کاربر در یک ستون JSON.",
        detail: "یکتای (جزوه، کاربر)؛ ثبت ساده با یک upsert.",
        pros: ["یک upsert ساده", "خواندنِ پاسخ‌های یک کاربر ارزان"],
        cons: ["هر آمارِ جمعی یعنی بازکردن JSON تک‌تک رکوردها"],
      },
      {
        id: "guest-too",
        name: "دو گونه: کاربر + مهمانِ کوکی",
        summary: "همان جدول با فیلد نوعِ رأی‌دهنده؛ مهمان با کوکی رأی می‌دهد.",
        detail: "تنها راهِ گرفتن رأی از مهمان‌ها؛ ولی کوکی پاک‌شدنی است و دوباره‌رأی آسان.",
        pros: ["مهمان هم مشارکت می‌کند"],
        cons: ["کوکی پاک‌شدنی؛ دوباره‌رأی آسان", "برای تصمیمِ قطعی اعتمادپذیر نیست"],
      },
    ],
  },
  {
    id: "quality",
    section: 2,
    title: "کیفیت و ضد سوءاستفاده",
    question: "کی رأی معتبر شمرده شود؟",
    why: "بازخوردی که ارزان گرفته شود، گران می‌شود: رأیِ بی‌مطالعه یا ساختگی، تصمیمِ جامعه را می‌سوزاند.",
    options: [
      {
        id: "minimal",
        name: "مینیمال",
        summary: "هر کاربر به‌ازای هر سؤال یک رأیِ قابل‌ویرایش؛ بدون شرط مطالعه.",
        detail: "ساده‌ترین قانون؛ هر رأی ثبت‌شده به جمع می‌رود.",
        pros: ["مشارکت بی‌مانع"],
        cons: ["رأیِ بی‌مطالعه و ساختگی مثل رأیِ واقعی می‌شمرد"],
      },
      {
        id: "evidence",
        name: "رأی با شاهد مطالعه",
        tag: "پیشنهاد من",
        summary: "رأی معتبر فقط با شاهد مطالعه (حداقل ۳۰ ثانیه یا ۱۵٪ اسکرول)؛ سقف روزانهٔ ۲۰ بازخورد؛ رأی مهمان فقط به نمایش عمومی می‌رود، تصمیمِ قطعی فقط با کاربر واردشده.",
        detail: "یکتایی و قابل‌ویرایش‌بودن سر جای خودش می‌ماند؛ فقط رأیِ بی‌شاهد، وزنِ تصمیم‌گیری ندارد.",
        pros: ["رأیِ شتاب‌زده و ساختگی وزن نمی‌گیرد", "سقف روزانه، اسپم را می‌خواباند"],
        cons: ["یک شمارشِ ساده‌تر ولی کم‌دردتر از انتظار: کاربرِ واقعیِ عجول هم گاهی رد می‌شود"],
      },
      {
        id: "strict",
        name: "سخت‌گیرانه",
        summary: "فقط کاربر واردشده‌ای که جزوه در کتابخانه‌اش بوده یا کامل خوانده؛ وزن رأی معلم دو.",
        detail: "کیفیتِ بالاتر، مشارکتِ پایین‌تر.",
        pros: ["بالاترین اعتماد به رأی‌ها"],
        cons: ["رأیِ دانش‌آموزِ عجول از دست می‌رود؛ داوریِ وزن‌دار توضیح می‌خواهد"],
      },
    ],
  },
  {
    id: "results",
    section: 2,
    title: "نمایش نتایج",
    question: "چه کسی آمار بازخوردها را ببیند؟",
    why: "شفافیت اصل دو است؛ ولی رأیِ تک‌تکِ کسی نباید به ابزار فشار تبدیل شود.",
    options: [
      {
        id: "author-only",
        name: "فقط نویسنده و ادمین",
        summary: "آمار جایی عمومی نمایش داده نمی‌شود.",
        detail: "دادهٔ خام نزد نویسنده و ادمین می‌ماند.",
        pros: ["کمترین فشار اجتماعی"],
        cons: ["خواننده می‌بیند رأیش به جایی نمی‌رسد؛ انگیزهٔ بازخورد کم می‌شود"],
      },
      {
        id: "aggregate-public",
        name: "جمع‌بندی عمومی، تک‌رأی خصوصی",
        tag: "پیشنهاد من",
        summary: "نویسنده پنل کامل می‌بیند؛ روی صفحهٔ جزوه فقط یک خط جمع‌بندی: «۸۵٪ گفتند این جزوه حسابانه»، «۷۸٪ گفتند کمکش کرد».",
        detail: "جمع‌بندی فقط بعد از حداقل ۳ رأی معتبر نمایش داده می‌شود تا جزوهٔ کم‌رأی، درصدِ قلابیِ ۱۰۰٪ نگیرد. رأیِ تک‌تکِ هیچ‌کس دیده نمی‌شود.",
        pros: ["شفافیتِ اصل دو، بدون نمایش تک‌رأی‌ها", "خواننده می‌بیند رأیش اثر دارد"],
        cons: ["قابلیتِ سوق‌دادن به جمع‌بندی از راه رأیِ گروهی هنوز هست، فقط بی‌سروصدا"],
      },
      {
        id: "full-public",
        name: "عمومی کامل",
        summary: "توزیع کامل هر سؤال روی صفحهٔ جزوه.",
        detail: "شفاف‌ترین حالت.",
        pros: ["شفافیت کامل"],
        cons: ["در جزوه‌های کم‌خوان زشت و گیج‌کننده می‌شود", "رأیِ گروهیِ فراخوانده را تشویق می‌کند"],
      },
    ],
  },
  {
    id: "motivation",
    section: 2,
    title: "انگیزهٔ بازخورددادن",
    question: "به بازخوردگزار چه چیزی بدهیم؟",
    why: "بدون انگیزه، بازخورد کم می‌آید؛ با انگیزهٔ اشتباه، رأیِ بی‌هدف می‌آید.",
    options: [
      {
        id: "none",
        name: "هیچ",
        summary: "فقط پیام تشکر؛ بازخوردِ بی‌انگیزه و صادق.",
        detail: "ساده‌ترین مسیر؛ انگیزهٔ شرکت کم.",
        pros: ["هیچ رأیِ امتیازیِ بی‌هدف درست نمی‌شود"],
        cons: ["نرخ مشارکت پایین می‌ماند"],
      },
      {
        id: "score",
        name: "امتیاز مشارکت + عنوان",
        tag: "پیشنهاد من",
        summary: "به‌ازای بازخوردِ شمردنی، اندکی امتیاز Contribution (همان متریک فعلی) و بعد از مثلاً ۲۵ بازخورد معتبر، عنوان «بازخوردگزار فعال».",
        detail: "بدون لیدربورد؛ انگیزهٔ شخصی، نه رقابت عمومی.",
        pros: ["انگیزهٔ نرم بدون فشار رقابت", "هم‌خوان با سیستم امتیاز مشارکتِ موجود"],
        cons: ["قاعده‌گیریِ ضد ارزآوریِ امتیاز لازم است (سقف روزانه کمکش می‌کند)"],
      },
      {
        id: "leaderboard",
        name: "لیدربورد عمومی",
        summary: "فهرست برترین بازخوردگزارها در صفحهٔ جامعه.",
        detail: "انگیزهٔ قوی؛ ریسکِ بازخوردِ بی‌هدف برای امتیاز.",
        pros: ["انگیزه و رقابت بالا"],
        cons: ["رأیِ بی‌هدف برای امتیاز؛ فشارِ رقابتِ بی‌مورد"],
      },
    ],
  },

  // ---------- section 3: scope ----------

  {
    id: "scope",
    section: 3,
    title: "حجم اجرای اول",
    question: "اولین نسخه‌ای که می‌سازم چقدر از این طرح را داشته باشد؟",
    why: "می‌شود همه را یک‌جا ساخت، یا هسته را اول دید و بقیه را بعد.",
    options: [
      {
        id: "mvp",
        name: "هسته",
        tag: "پیشنهاد من",
        summary: "گزینهٔ «نمی‌دانم» برای درس و سطح و روش + کارت بازخوردِ دوگامی + جدول بازخورد + آستانه و اعلان به نویسنده.",
        detail: "همهٔ چیزهایی که حلقهٔ کامل را می‌بندند؛ دعوت نرم، مهمان، عنوان مشارکت و فیلتر ویژه به نسخهٔ بعد می‌روند.",
        pros: ["حلقهٔ کامل (آپلود، خواندن، رأی، تصمیم) از روز اول کار می‌کند", "ریسک کمتر، بازخوردِ واقعی زودتر می‌آید"],
        cons: ["چند قابلیتِ دیگری که در این صفحه دیدی، کمی بعد می‌آید"],
      },
      {
        id: "full",
        name: "کامل از روز اول",
        summary: "همهٔ گزینه‌های انتخابی‌ات در همین نسخه.",
        detail: "از دعوت نرم تا عنوان مشارکت و فیلتر ویژه.",
        pros: ["یک بار کار، همه‌چیز با هم"],
        cons: ["زمان بیشتر، تست سنگین‌تر؛ اگر ایده‌ای حین راه‌اندازی عوض شود، جریمه‌اش گران است"],
      },
      {
        id: "feedback-only",
        name: "فقط بازخورد",
        summary: "اول فقط سرویس بازخورد، بدون تغییر فرم آپلود.",
        detail: "«نمی‌دانم» بعداً.",
        pros: ["کوچک‌ترین تغییر"],
        cons: ["حلقه ناقص می‌ماند: بازخورد جمع می‌شود ولی هیچ فیلدی بی‌جواب نمی‌ماند که پر شود"],
      },
    ],
  },
];

const SECTION_TITLES: Record<number, { title: string; intro: string }> = {
  1: {
    title: "بخش ۱ — «نمی‌دانم — جامعه تصمیم بگیرد» در آپلود جزوه",
    intro: "تایپیست جزوه را آورد، ولی نمی‌داند مال کدام درس است یا سطحش چقدر است. الان یا حدس می‌زند (و جزوه در فیلتر غلط گم می‌شود) یا آپلود رد می‌شود. این بخش هر چهار تصمیمِ این گزینه را نشان می‌دهد.",
  },
  2: {
    title: "بخش ۲ — بازخورد بعد از خواندن",
    intro: "موتورِ تصمیم‌گیریِ جامعه: خوانندهٔ واقعی بعد از خواندن با چند سؤالِ خیلی ساده کمک می‌کند همهٔ جزوه‌ها درست‌تر دسته‌بندی و بهتر توصیف شوند، حتی جزوه‌هایی که هیچ فیلد «نمی‌دانم»ی ندارند.",
  },
  3: {
    title: "بخش ۳ — اجرا",
    intro: "چقدر از این طرح در نسخهٔ اول بیاید.",
  },
};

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

// ---------- feedback widget demo ----------

type DemoShape = "inline" | "invite" | "sheet";

const DEMO_SUBJECTS = ["حسابان", "ریاضی", "هندسه", "فیزیک", "شیمی", "هنوز نمی‌دونم"];

function FeedbackDemo() {
  const [shape, setShape] = useState<DemoShape>("inline");
  const [opened, setOpened] = useState(true); // برای دعوت نرم
  const [sheetOpen, setSheetOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [helpful, setHelpful] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | null>(null);

  function reset() {
    setStep(0);
    setHelpful(null);
    setSubject(null);
    setOpened(true);
    setSheetOpen(false);
  }

  const visible = shape === "inline" || (shape === "invite" && opened);
  const widget = (
    <div className="mt-4 rounded-xl border-2 border-dashed border-[#dd614c]/60 bg-[#dd614c]/5 p-4">
      {step === 0 && (
        <div>
          <p className="text-sm font-black">یک سؤال ساده ازت داریم</p>
          <p className="mt-1 text-[13px]">این جزوه کمکت کرد؟</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => { setHelpful("بله"); setStep(1); }}>
              بله
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setHelpful("نه"); setStep(1); }}>
              نه
            </Button>
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            رأیت به‌ازای این جزوه ثبت می‌شود و تا همیشه می‌توانی عوضش کنی.
          </p>
        </div>
      )}
      {step === 1 && (
        <div>
          <p className="text-sm font-black">
            {helpful === "نه"
              ? "حالا یک سؤال بیشتر"
              : "خوشحال شدیم. حالا یک سؤال بیشتر"}
          </p>
          <p className="mt-1 text-[13px]">به نظرت این جزوه واقعاً مال کدوم درسه؟</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            آپلودکننده درسش را نمی‌دانست؛ رأی تو جای خالی را پر می‌کند.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO_SUBJECTS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => { setSubject(s); setStep(2); }}
                className={cn(
                  "rounded-lg border-2 px-3 py-1.5 text-[13px] font-bold transition-colors",
                  s === "هنوز نمی‌دونم"
                    ? "border-border bg-muted text-muted-foreground hover:border-foreground/40"
                    : "border-edge bg-background hover:border-[#dd614c] hover:bg-[#dd614c]/10"
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      {step === 2 && (
        <div>
          <p className="flex items-center gap-2 text-sm font-black text-[#16A34A]">
            <Check className="size-4" aria-hidden="true" /> ثبت شد، ممنون!
          </p>
          <p className="mt-1 text-[13px]">
            رأی تو: کمک کرد ({helpful})، درس: {subject}
          </p>
          <div className="mt-3 rounded-lg border-2 border-edge bg-background p-3">
            <p className="text-[11px] font-black text-muted-foreground">جمع‌بندی روی صفحهٔ جزوه (نمونه)</p>
            <p className="mt-1 text-[13px] font-bold">۸۵٪ گفتند این جزوه حسابانه</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-[85%] rounded-full bg-[#dd614c]" />
            </div>
            <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
              بعد از رسیدن به آستانه، پیشنهاد «درس: حسابان» برای نویسندهٔ جزوه می‌رود؛ تأیید کرد فوری اعمال می‌شود، ۱۴ روز سکوت کرد خودش اعمال می‌شود.
            </p>
          </div>
          <Button size="sm" variant="ghost" className="mt-3" onClick={reset}>
            <RotateCcw className="size-3.5" aria-hidden="true" /> دوباره ببین
          </Button>
        </div>
      )}
    </div>
  );

  const shapes: { id: DemoShape; label: string }[] = [
    { id: "inline", label: "کارت آخر محتوا" },
    { id: "invite", label: "دعوت نرم شناور" },
    { id: "sheet", label: "برگهٔ پایین صفحه" },
  ];

  return (
    <div className="rounded-2xl border-2 border-edge bg-card p-4 sm:p-6">
      <h3 className="text-base font-black sm:text-lg">دِمو: کارت بازخورد در صفحهٔ جزوه (تعاملی)</h3>
      <p className="mt-1 text-xs leading-6 text-muted-foreground">
        نمونهٔ کار می‌کند؛ جریان را تا انتها کلیک کن. شکل نمایش را هم می‌توانی عوضی کنی.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="شکل نمایش بازخورد">
        {shapes.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={shape === s.id}
            onClick={() => { setShape(s.id); reset(); }}
            className={cn(
              "rounded-lg border-2 px-3 py-1.5 text-[13px] font-black transition-colors",
              shape === s.id
                ? "border-[#dd614c] bg-[#dd614c]/10 text-[#dd614c]"
                : "border-edge bg-background hover:border-foreground/30"
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="relative mt-4 overflow-hidden rounded-xl border-2 border-edge bg-background p-4 sm:p-5">
        {/* mock pamphlet */}
        <p className="text-lg font-black">حسابان ۲ — مشتق و کاربردهای آن</p>
        <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-black">
          <span className="rounded-md border border-[#dd614c]/40 bg-[#dd614c]/10 px-2 py-0.5 text-[#dd614c]">
            درس: ؟ جامعه تصمیم می‌گیرد
          </span>
          <span className="rounded-md border border-[#DAA144]/50 bg-[#DAA144]/10 px-2 py-0.5 text-[#8a6a24] max-lg:text-[#E8C97A]">
            سطح: ؟ جامعه تصمیم می‌گیرد
          </span>
          <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-muted-foreground">
            پایه: یازدهم
          </span>
        </div>
        <div className="mt-3 space-y-2" aria-hidden="true">
          <div className="h-2 rounded bg-muted" style={{ width: "96%" }} />
          <div className="h-2 rounded bg-muted" style={{ width: "88%" }} />
          <div className="h-2 rounded bg-muted" style={{ width: "91%" }} />
          <div className="h-2 rounded bg-muted" style={{ width: "64%" }} />
        </div>

        {shape === "inline" && visible && widget}
        {shape === "invite" && (
          <>
            {visible && widget}
            {!visible && (
              <button
                type="button"
                onClick={() => setOpened(true)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#dd614c]/50 bg-[#dd614c]/10 px-4 py-2.5 text-[13px] font-black text-[#dd614c] transition-colors hover:bg-[#dd614c]/20"
              >
                یک سؤال ازت داریم، بزن اینجا
              </button>
            )}
          </>
        )}
        {shape === "sheet" && (
          <>
            <Button size="sm" variant="outline" className="mt-4" onClick={() => setSheetOpen(true)}>
              بستن جزوه (شبیه‌سازی خروج)
            </Button>
            {sheetOpen && (
              <div
                className="absolute inset-x-0 bottom-0 rounded-t-2xl border-2 border-b-0 border-edge bg-card p-4 shadow-[0_-4px_0_0_rgba(0,0,0,0.15)]"
                role="dialog"
                aria-label="برگهٔ بازخورد"
              >
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-black text-muted-foreground">نمونهٔ برگهٔ پایین صفحه</p>
                  <button
                    type="button"
                    onClick={() => setSheetOpen(false)}
                    aria-label="بستن"
                    className="rounded-md p-1 hover:bg-muted"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
                {widget}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------- upload-form mock ----------

function UploadFormMock() {
  return (
    <div className="rounded-2xl border-2 border-edge bg-card p-4 sm:p-5">
      <p className="text-sm font-black">در فرم آپلود، گزینهٔ جدید این‌طور دیده می‌شود:</p>
      <div className="mt-3 grid gap-2 text-[13px] sm:grid-cols-3">
        <div className="rounded-lg border-2 border-[#dd614c]/60 bg-[#dd614c]/5 p-3">
          <p className="text-[11px] font-black text-muted-foreground">درس *</p>
          <p className="mt-1 font-black text-[#dd614c]">نمی‌دانم — جامعه تصمیم بگیرد</p>
        </div>
        <div className="rounded-lg border-2 border-edge bg-background p-3">
          <p className="text-[11px] font-black text-muted-foreground">روش تدریس</p>
          <p className="mt-1 font-bold">مفهومی</p>
        </div>
        <div className="rounded-lg border-2 border-[#dd614c]/60 bg-[#dd614c]/5 p-3">
          <p className="text-[11px] font-black text-muted-foreground">سطح دشواری *</p>
          <p className="mt-1 font-black text-[#dd614c]">نمی‌دانم — جامعه تصمیم بگیرد</p>
        </div>
      </div>
      <p className="mt-2 text-xs leading-6 text-muted-foreground">
        فیلدِ «نمی‌دانم» اجازهٔ انتشار می‌دهد، روی جزوه برچسب می‌گذارد و تا وقتی جامعه تصمیم نگرفته، همان‌طور دسته‌بندی‌نشده می‌ماند.
      </p>
    </div>
  );
}

// ---------- main view ----------

const STORY_STEPS = [
  "تایپیست جزوه را آپلود می‌کند و برای «درس» یا «سطح» گزینهٔ «نمی‌دانم — جامعه تصمیم بگیرد» را می‌زند.",
  "جزوه همان موقع منتشر می‌شود؛ با برچسب «در انتظار تشخیص جامعه»، نه گم، نه قفل.",
  "خوانندهٔ واقعی جزوه را می‌خواند؛ در پایان دو سؤال کوتاه می‌بیند: «کمکت کرد؟» و «واقعاً مال کدوم درسه؟».",
  "رأی‌ها جمع می‌شود؛ وقتی به آستانه رسید، پیشنهاد برای نویسنده می‌رود.",
  "نویسنده تأیید می‌کند (یا مهلت تمام می‌شود) و فیلد قطعی می‌شود؛ همهٔ آن در تاریخچه ثبت می‌ماند.",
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
    const lines = ["انتخاب‌های من برای لابراتوار بازخورد جامعه:"];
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
            لابراتوار مُنت‌آموز — پیش‌نمایش طراحی (هیچ‌چیزِ این صفحه هنوز روی کد یا دیتابیس اعمال نشده)
          </p>
          <h1 className="mt-2 text-2xl font-black leading-snug sm:text-3xl">
            «نمی‌دانم — جامعه تصمیم بگیرد» + بازخورد بعد از خواندن
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
            دو نیمهٔ یک سرویس: هنگام آپلود، آپلودکننده هر فیلدی را که نمی‌داند رها می‌کند؛ خواننده‌های واقعی بعد از خواندن با چند سؤالِ خیلی ساده آن را پر می‌کنند و همهٔ جزوه‌ها را بهتر توصیف می‌کنند. برای هر امکان چند گزینه آورده‌ام؛ یکی را انتخاب کن، آخرِ صفحه هم دکمهٔ کپیِ خلاصه است. گزینه‌های پیشنهادی من از قبل انتخاب شده‌اند و می‌توانی همه را عوض کنی.
          </p>
        </header>

        {/* story */}
        <div className="mt-8 rounded-2xl border-2 border-edge bg-card p-4 sm:p-6">
          <h2 className="text-lg font-black">سازِ کار در یک نگاه</h2>
          <ol className="mt-3 grid gap-2 text-[13px] leading-6 sm:grid-cols-2">
            {STORY_STEPS.map((s, i) => (
              <li key={i} className="flex gap-2 rounded-xl border-2 border-edge bg-background p-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#dd614c] text-[11px] font-black text-white">
                  {faNumber(i + 1)}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4">
            <UploadFormMock />
          </div>
        </div>

        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_300px]">
          {/* main column */}
          <div className="min-w-0 space-y-10">
            {([1, 2] as const).map((sectionNo) => (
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
                {sectionNo === 1 && (
                  <div className="mt-6">
                    <FeedbackDemo />
                  </div>
                )}
              </section>
            ))}

            <section>
              <SectionHeading
                no={3}
                title={SECTION_TITLES[3].title}
                intro={SECTION_TITLES[3].intro}
              />
              <div className="space-y-5">
                {DIMENSIONS.filter((d) => d.section === 3).map((d) => (
                  <DimensionCard
                    key={d.id}
                    dim={d}
                    index={DIMENSIONS.indexOf(d) + 1}
                    picked={picks[d.id]}
                    onPick={pick}
                  />
                ))}
              </div>
            </section>

            {/* architecture */}
            <section>
              <SectionHeading
                no={4}
                title="چه چیزی زیر پوست عوض می‌شود (بعد از تأیید تو)"
                intro="خلاصهٔ فنی؛ جزئیات در PR و ADRِ مربوط می‌آید."
              />
              <div className="space-y-3 text-[13px] leading-7">
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">مهاجرت دیتابیس (Prisma + SQLite)</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>ستون‌های subject و teachingMethod و difficulty روی Pamphlet قابل‌خالی‌شدن می‌شوند (به شکل بخش ۱).</li>
                    <li>جدول تازهٔ PamphletFeedback برای رأی‌های سؤال‌به‌سؤال، با ایندکس‌های جمع‌آوری.</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">ثابت‌ها و سؤال‌ها</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>برچسب «نمی‌دانم — جامعه تصمیم بگیرد» و رفتارش در src/lib/constants.ts.</li>
                    <li>تعریف سؤال‌ها و گزینه‌هایشان هم در کد؛ اصلاح سؤال مهاجرت دیتا نمی‌خواهد.</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">API تازه</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>ثبت و ویرایش رأی روی جزوه (بعد از چکِ قابل‌خواندن‌بودن و شاهد مطالعه).</li>
                    <li>جمع‌بندی در همان خواندنِ جزوه؛ پنل کاملِ نویسنده مسیر جدا.</li>
                    <li>پیمایشِ مهلت‌دار برای «پیشنهاد به نویسنده + اعمال خودکار»، با اعلانِ موجود.</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">رابط کاربری</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>فرم آپلود: گزینهٔ جدید در سه select و پیام راهنما.</li>
                    <li>صفحهٔ جزوه: برچسب «؟ جامعه تصمیم می‌گیرد»، کارت بازخورد، خط جمع‌بندی.</li>
                    <li>پنل نویسنده: پیشنهادهای در انتظار تأیید؛ فیلتر «در انتظار تشخیص جامعه».</li>
                  </ul>
                </div>
                <div className="rounded-xl border-2 border-edge bg-card p-4">
                  <p className="font-black">تست و فرایند</p>
                  <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
                    <li>واحد: آستانه، جمع‌بندی، شاهد مطالعه، تناقض‌یابی.</li>
                    <li>یکپارچگی: API ثبت/ویرایش رأی و اعمال پیشنهاد.</li>
                    <li>E2E: آپلود «نمی‌دانم» تا رأی و پیشنهاد.</li>
                    <li>مسیر همیشگی: شاخهٔ جدا، commitها، PR، بازبینی مستقل، ادغام؛ به‌همراه ADR تازه (چون معناشناسی انتشار و دیتابیس را عوض می‌کند).</li>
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
                خلاصه را در چت بفرست؛ از همان انتخاب‌ها، شاخهٔ تازه باز می‌کنم، مهاجرت دیتابیس و API و رابط کاربری را می‌سازم، تست‌ها را می‌گیرم و PR با بازبینی مستقل می‌گذارم.
              </p>
            </div>
          </aside>
        </div>

        <footer className="mt-10 border-t-2 border-edge pt-4 text-xs text-muted-foreground">
          صفحهٔ پیش‌نمایش است؛ ایندکس نمی‌شود و هیچ داده‌ای از دیتابیس واقعی نمی‌خواند.
        </footer>
      </div>
    </div>
  );
}
