// مُنت‌آموز — shared constants (Persian educational taxonomy)

/** ADR-0023 — قالب محتوای نسخهٔ جزوه. */
export const PAMPHLET_FORMATS = ["markdown", "latex", "typst", "html"] as const;
export type PamphletFormat = (typeof PAMPHLET_FORMATS)[number];

/** قالب پیش‌فرض رکوردهای قدیمی (ستون format در دیتابیس). */
export const DEFAULT_PAMPHLET_FORMAT: PamphletFormat = "markdown";

/** نام فارسی قالب‌ها برای UI. */
export const PAMPHLET_FORMAT_LABELS: Record<PamphletFormat, string> = {
  markdown: "Markdown",
  latex: "LaTeX",
  typst: "Typst",
  html: "HTML",
};

export function isPamphletFormat(value: unknown): value is PamphletFormat {
  return (
    typeof value === "string" &&
    (PAMPHLET_FORMATS as readonly string[]).includes(value)
  );
}

/** Minimum trimmed content length of a pamphlet version. The forms and the
 * API share it so the client never lets through what the server rejects. */
export const PAMPHLET_CONTENT_MIN_LENGTH = 30;

/** ADR-0021 — مقاطع تحصیلی. */
export const STAGES = ["ابتدایی", "متوسطه", "دانشگاهی"] as const;
export type Stage = (typeof STAGES)[number];

/** مقطع پیش‌فرض رکوردهای قدیمی (ستون stage در دیتابیس). */
export const DEFAULT_STAGE: Stage = "متوسطه";

/** ADR-0021 — پایه‌های مجاز هر مقطع. */
export const GRADES_BY_STAGE: Record<Stage, readonly string[]> = {
  ابتدایی: ["اول", "دوم", "سوم", "چهارم", "پنجم", "ششم"],
  متوسطه: ["هفتم", "هشتم", "نهم", "دهم", "یازدهم", "دوازدهم"],
  دانشگاهی: ["کارشناسی", "کارشناسی ارشد", "دکتری"],
};

/** همهٔ پایه‌های مجاز در هر سه مقطع. */
export const ALL_GRADES: readonly string[] = STAGES.flatMap(
  (stage) => GRADES_BY_STAGE[stage]
);

/** @deprecated نام قدیمی — همان ALL_GRADES (سازگاری با مصرف‌کننده‌های قبلی). */
export const GRADES = ALL_GRADES;

export function isStage(value: unknown): value is Stage {
  return typeof value === "string" && (STAGES as readonly string[]).includes(value);
}

/** مقطع یک پایه؛ پایهٔ ناشناخته null. */
export function stageForGrade(grade: string): Stage | null {
  for (const stage of STAGES) {
    if (GRADES_BY_STAGE[stage].includes(grade)) return stage;
  }
  return null;
}

/** پایه‌های یک مقطع (کپی read-only؛ مقدار نامعتبر خالی است). */
export function gradesForStage(stage: Stage): readonly string[] {
  return GRADES_BY_STAGE[stage] ? [...GRADES_BY_STAGE[stage]] : [];
}

/** آیا پایه برای این مقطع مجاز است. */
export function isValidStageGrade(stage: string, grade: string): boolean {
  return isStage(stage) && GRADES_BY_STAGE[stage].includes(grade);
}

/**
 * ADR-0021 — تعیین مقطع از ورودی اختیاری + پایهٔ اعتبارسنجی‌شده.
 * خروجی: مقطع نهایی یا پیام خطای فارسی.
 * «stage» خالی/غایب از خود پایه استخراج می‌شود (سازگاری با API قدیمی).
 */
export function resolveStageForGrade(grade: string, stageInput: unknown): Stage | string {
  const derived = stageForGrade(grade);
  if (!derived) return "پایهٔ تحصیلی انتخاب‌شده معتبر نیست";
  if (stageInput === undefined || stageInput === null || stageInput === "") return derived;
  if (!isStage(stageInput)) return "مقطع تحصیلی انتخاب‌شده معتبر نیست";
  if (stageInput !== derived) return "مقطع تحصیلی با پایهٔ تحصیلی هم‌خوانی ندارد";
  return derived;
}

export const SUBJECTS = [
  "ریاضی",
  "علوم",
  "هندسه",
  "حسابان",
  "آمار و احتمال",
  "فیزیک",
  "شیمی",
  "زیست‌شناسی",
  "ادبیات فارسی",
  "عربی",
  "دینی",
  "زبان انگلیسی",
  "تاریخ",
  "جغرافیا",
] as const;

export const TEACHING_METHODS = [
  "مفهومی",
  "مثال‌محور",
  "کنکوری",
  "جمع‌بندی",
  "حل تمرین",
  "داستان‌محور",
] as const;

export const DIFFICULTIES = ["مقدماتی", "متوسط", "پیشرفته"] as const;

export const ROLES = ["معلم", "دانش‌آموز", "تایپیست", "برنامه‌نویس"] as const;

export const MR_STATUS_LABELS: Record<string, string> = {
  OPEN: "باز",
  MERGED: "پذیرفته‌شده",
  REJECTED: "ردشده",
};

export const METHOD_STYLES: Record<string, string> = {
  مفهومی: "bg-[#DD614C]/10 text-[#DD614C] border-[#DD614C]/40",
  مثال‌محور: "bg-[#DAA144]/10 text-[#8a6a24] max-lg:text-[#E8C97A] border-[#DAA144]/50",
  کنکوری: "bg-[#D97706]/10 text-[#D97706] border-[#D97706]/40",
  جمع‌بندی: "bg-[#16A34A]/10 text-[#16A34A] max-lg:text-[#4ADE80] border-[#16A34A]/40",
  "حل تمرین": "bg-muted text-foreground/80 border-border",
  "داستان‌محور": "bg-muted text-foreground/80 border-border",
};

export const DIFFICULTY_STYLES: Record<string, string> = {
  مقدماتی: "bg-[#16A34A]/10 text-[#16A34A] max-lg:text-[#4ADE80] border-[#16A34A]/40",
  متوسط: "bg-[#D97706]/10 text-[#D97706] border-[#D97706]/40",
  پیشرفته: "bg-[#DC2626]/10 text-[#DC2626] max-lg:text-[#F87171] border-[#DC2626]/40",
};

// ===================== P99 / ADR-0026 — «نمی‌دانم» + بازخورد جامعه =====================

/** برچسب گزینهٔ «نمی‌دانم» در فرم آپلود (ستون nullable = همین معنا). */
export const PAMPHLET_UNKNOWN_LABEL = "نمی‌دانم — جامعه تصمیم بگیرد";

/** برچسب کوتاه روی کارت جزوه تا وقتی جامعه تصمیم نگرفته. */
export const PAMPHLET_UNKNOWN_BADGE = "؟ جامعه تصمیم می‌گیرد";

/** استایل برچسب «نمی‌دانم» (طلاییِ نقطه‌چین، متمایز از مقدارهای واقعی). */
export const UNKNOWN_FIELD_STYLE =
  "border-dashed border-[#DAA144]/60 bg-[#DAA144]/10 text-[#8a6a24] max-lg:text-[#E8C97A]";

/** کلیدهای سؤالِ بازخورد (کدنویسی‌شده؛ افزودن سؤال مهاجرت دیتا نمی‌خواهد). */
export const FEEDBACK_QUESTION_KEYS = ["HELPFUL", "SUBJECT", "DIFFICULTY", "METHOD", "FLAWS"] as const;
export type FeedbackQuestionKey = (typeof FEEDBACK_QUESTION_KEYS)[number];

export interface FeedbackQuestionDef {
  key: FeedbackQuestionKey;
  label: string; // سؤال به زبان کاربر
  options: readonly string[];
  multi: boolean; // چندانتخابی (FLAWS)
  /** فیلد دسته‌بندی جزوه که این سؤال می‌تواند قطعی کند (null = صرفاً نمایشی). */
  field: "subject" | "teachingMethod" | "difficulty" | null;
}

export const FEEDBACK_QUESTIONS: Record<FeedbackQuestionKey, FeedbackQuestionDef> = {
  HELPFUL: { key: "HELPFUL", label: "این جزوه کمکت کرد؟", options: ["بله", "نه"], multi: false, field: null },
  SUBJECT: {
    key: "SUBJECT",
    label: "به نظرت این جزوه واقعاً مال کدوم درسه؟",
    options: [...SUBJECTS, "هنوز نمی‌دونم"],
    multi: false,
    field: "subject",
  },
  DIFFICULTY: {
    key: "DIFFICULTY",
    label: "سطحش برای تو چطور بود؟",
    options: [...DIFFICULTIES],
    multi: false,
    field: "difficulty",
  },
  METHOD: {
    key: "METHOD",
    label: "روش تدریسش چی بود؟",
    options: [...TEACHING_METHODS],
    multi: false,
    field: "teachingMethod",
  },
  FLAWS: {
    key: "FLAWS",
    label: "ایرادش چی بود؟ (چندتا می‌تونی بزنی)",
    options: ["غلط تایپی", "فرمول یا متن غلط", "ناقصه", "عکس‌ها خرابن", "قدیمیه", "بی‌ایراد"],
    multi: true,
    field: null,
  },
};

/** گزینهٔ «هنوز نمی‌دونم» به تصمیم‌گیری کمک نمی‌کند؛ در جمع‌بندی جدا می‌شود. */
export const FEEDBACK_UNSURE_VALUE = "هنوز نمی‌دونم";

/** آستانه‌ها (P99) — از این‌جا خوانده می‌شوند تا تست‌ها و UI یک عدد ببینند. */
export const FEEDBACK_MIN_VALID_VOTES = 10; // حداقل رأی معتبر برای پیشنهاد به نویسنده
export const FEEDBACK_MAJORITY_RATIO = 0.6; // سهم اکثریت لازم (۶۰٪)
export const FEEDBACK_PUBLIC_MIN_VOTES = 3; // حداقل رأی معتبر برای نمایش جمع‌بندی عمومی
export const FEEDBACK_AUTHOR_DEADLINE_DAYS = 14; // سکوت نویسنده = اعمال خودکار
export const FEEDBACK_DAILY_CAP = 20; // سقف بازخورد تازه در ۲۴ ساعت
export const FEEDBACK_MIN_READING_SECONDS = 30; // شاهد مطالعه: ۳۰ ثانیه …
export const FEEDBACK_MIN_SCROLL_PERCENT = 15; // … یا ۱۵٪ اسکرول
export const FEEDBACK_REOPEN_VOTE_GAP = 10; // رأی تازه لازم برای بازشدن پیشنهادِ ردشده
export const FEEDBACK_ACTIVE_TITLE_COUNT = 25; // عنوان «بازخوردگزار فعال»

export const FEEDBACK_ACTIVE_TITLE = "بازخوردگزار فعال";

/** آستانه‌های «پیشنهاد اصلاح» (موج ۱ بازطراحی — ADR-0028). جزئیات عامل:
 * آستانهٔ اعمال خودکار پایین‌تر از بازخورد دسته‌بندی است (تصمیم کوچک‌تر، رأی
 * کم‌تر لازم) و با دادهٔ واقعی تنظیم می‌شود. */
export const EDIT_SUGGESTION_DEADLINE_DAYS = 14; // سکوت نویسنده = مسیر رأی جامعه
export const EDIT_SUGGESTION_AUTO_MIN_ENDORSE = 3; // حداقل موافق برای اعمال خودکار
export const EDIT_SUGGESTION_AUTO_RATIO = 0.6; // سهم موافق لازم (۶۰٪)
export const EDIT_SUGGESTION_MAX_SELECTED = 2000; // حداکثر نویسهٔ متن نشان‌شده
export const EDIT_SUGGESTION_MAX_SUGGESTED = 20000; // حداکثر نویسهٔ جانشین
export const EDIT_SUGGESTION_MAX_NOTE = 500; // توضیح اختیاری
export const EDIT_SUGGESTION_CREATE_RATE = { limit: 10, windowSec: 3600 }; // ثبت پیشنهاد
export const EDIT_SUGGESTION_VOTE_RATE = { limit: 30, windowSec: 3600 }; // رأی/تغییر رأی

export const SESSION_COOKIE = "ma_session";
export const SESSION_MAX_AGE = 60 * 60 * 24; // 24h — standard login (P10)

/** مقدار نگهبان سمت کلاینت برای گزینهٔ «نمی‌دانم» در Select (radix مقدار خالی نمی‌گیرد). */
export const FEEDBACK_UNKNOWN_VALUE = "__unknown__";
export const SESSION_MAX_AGE_REMEMBER = 60 * 60 * 24 * 30; // 30d — «مرا به خاطر بسپار» (P10)

export const SORT_OPTIONS = [
  { value: "newest", label: "جدیدترین" },
  { value: "top", label: "بهترین امتیاز" },
  { value: "popular", label: "پربازدیدترین" },
  { value: "forks_desc", label: "پرنسخهٔ مستقل‌ترین" },
] as const;

// ===================== Phase 2 — Teaching Marketplace =====================

/** پلتفرم ۲۰٪ کمیسیون، معلم ۸۰٪ */
export const PLATFORM_COMMISSION_PERCENT = 20;

export const TXN_LABELS: Record<string, string> = {
  DEPOSIT: "شارژ کیف پول",
  WITHDRAW: "برداشت",
  SESSION_PAYMENT: "پرداخت جلسه",
  SESSION_REFUND: "بازگشت وجه جلسه",
  SESSION_EARNING: "درآمد تدریس",
  COURSE_PURCHASE: "خرید دوره",
  COURSE_EARNING: "فروش دوره",
};

export const TXN_STYLES: Record<string, string> = {
  DEPOSIT: "bg-[#16A34A]/10 text-[#16A34A] max-lg:text-[#4ADE80] border-[#16A34A]/40",
  WITHDRAW: "bg-muted text-foreground/80 border-border",
  SESSION_PAYMENT: "bg-[#DD614C]/10 text-[#DD614C] border-[#DD614C]/40",
  SESSION_REFUND: "bg-[#DAA144]/10 text-[#8a6a24] max-lg:text-[#E8C97A] border-[#DAA144]/50",
  SESSION_EARNING: "bg-[#16A34A]/10 text-[#16A34A] max-lg:text-[#4ADE80] border-[#16A34A]/40",
  COURSE_PURCHASE: "bg-[#DD614C]/10 text-[#DD614C] border-[#DD614C]/40",
  COURSE_EARNING: "bg-[#16A34A]/10 text-[#16A34A] max-lg:text-[#4ADE80] border-[#16A34A]/40",
};

export const SESSION_STATUS_LABELS: Record<string, string> = {
  BOOKED: "رزرو شده",
  COMPLETED: "برگزار شده",
  CANCELLED_STUDENT: "لغو توسط دانش‌آموز",
  CANCELLED_TEACHER: "لغو توسط معلم",
};

export const SESSION_STATUS_STYLES: Record<string, string> = {
  BOOKED: "bg-[#DAA144]/10 text-[#8a6a24] max-lg:text-[#E8C97A] border-[#DAA144]/50",
  COMPLETED: "bg-[#16A34A]/10 text-[#16A34A] max-lg:text-[#4ADE80] border-[#16A34A]/40",
  CANCELLED_STUDENT: "bg-muted text-foreground/80 border-border",
  CANCELLED_TEACHER: "bg-[#DC2626]/10 text-[#DC2626] max-lg:text-[#F87171] border-[#DC2626]/40",
};

export const SLOT_STATUS_LABELS: Record<string, string> = {
  OPEN: "آزاد",
  BOOKED: "رزروشده",
  BLOCKED: "مسدود",
};

export const COURSE_SORT_OPTIONS = [
  { value: "newest", label: "جدیدترین" },
  { value: "top", label: "بهترین امتیاز" },
  { value: "popular", label: "پرطرفدارترین" },
  { value: "price_asc", label: "ارزان‌ترین" },
  { value: "price_desc", label: "گران‌ترین" },
] as const;

export const MARKET_SORT_OPTIONS = [
  { value: "rating", label: "بهترین امتیاز کلاس" },
  { value: "price_asc", label: "ارزان‌ترین نرخ" },
  { value: "price_desc", label: "گران‌ترین نرخ" },
  { value: "sessions", label: "بیشترین جلسات" },
] as const;

/** Wallet limits (Toman) */
export const WALLET_MIN_DEPOSIT = 10_000;
export const WALLET_MAX_DEPOSIT = 5_000_000;
export const WALLET_MIN_WITHDRAW = 50_000;

/** Slot booking rules */
export const SLOT_MIN_PRICE = 20_000;
export const SLOT_MAX_PRICE = 2_000_000;
export const SLOT_DURATIONS = [30, 45, 60, 90, 120] as const;
/** Cancel ≥2h before start → full refund; closer → 50% teacher compensation */
export const SESSION_CANCEL_FULL_REFUND_HOURS = 2;
