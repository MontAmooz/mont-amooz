"use client";

// Demo-only page: close-button placement proposals for the final toast
// (P6 tilted pixel pop + n3 vertical progress bar on the right edge).

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Bell, Play, X } from "lucide-react";
import { Logo } from "@/components/edu/bits";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { faNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import "./toast-lab.css";

const SAMPLE = {
  title: "به کتابخانه اضافه شد",
  description: "جزوهٔ «مشتق و کاربردهای آن» ذخیره شد.",
};

const TOAST_LIFE_MS = 5000;

type CloseProposal = {
  id: string;
  no: number;
  name: string;
  tag?: string;
  place: string;
  look: string;
  note: string;
};

const PROPOSALS: CloseProposal[] = [
  {
    id: "x1",
    no: 1,
    name: "ساده بالا-چپ",
    tag: "کم‌ریسک‌ترین",
    place: "گوشهٔ بالا-چپ، بدون کادر",
    look: "همان ضربدر سادهٔ فعلی، فقط به گوشهٔ روبه‌رو منتقل شده؛ کم‌رنگ است و با هاور پررنگ می‌شود.",
    note: "کمترین تغییر و کمترین شلوغی؛ از نوار پیشرفت لبهٔ راست کاملاً فاصله دارد.",
  },
  {
    id: "x2",
    no: 2,
    name: "مربع پیکسلی بالا-چپ",
    tag: "پیشنهاد من",
    place: "گوشهٔ بالا-چپ، دکمهٔ ۲۶پیکسلی",
    look: "دکمهٔ مربعی با کادر ۲پیکسلی و سایهٔ سخت؛ با هاور برعکس می‌شود (زمینهٔ تیره، ضربدر روشن).",
    note: "هم‌خانواده با ظاهر پیکسلی پ۶؛ هدف کلیک مشخص و قرینهٔ جای قبلی در سمت مقابل نوار.",
  },
  {
    id: "x3",
    no: 3,
    name: "مربع پیکسلی وسط-چپ",
    tag: "راحت‌ترین کلیک",
    place: "لبهٔ چپ، در ارتفاع وسط کارت",
    look: "همان دکمهٔ مربعی، عمودی وسط کارت؛ جدا از متن و هم‌تراز با میانهٔ کارت.",
    note: "برای انگشت و ماوس راحت‌ترین محدوده است و متن هم با فاصلهٔ چپ می‌نشیند.",
  },
  {
    id: "x4",
    no: 4,
    name: "ریل چپ، قرینهٔ نوار",
    tag: "قرینه با نوار",
    place: "نوار باریک تمام‌قد لبهٔ چپ",
    look: "ستون ۳۰پیکسلی با خط جداکننده که کل آن دکمه است و ضربدر وسطش می‌نشیند.",
    note: "سمت راست زمان می‌ماند و سمت چپ بستن؛ کلیک روی کل ستون کار می‌کند.",
  },
  {
    id: "x5",
    no: 5,
    name: "گوشهٔ بریدهٔ بالا-چپ",
    tag: "امضای پیکسلی",
    place: "گوشهٔ بالا-چپ، چسبیده به کادر",
    look: "مربع ۲۸پیکسلی تیره که کاملاً در گوشه نشسته و ضربدر روشن داخل آن است.",
    note: "خیلی خوش‌خوان و خاص؛ با هاور به رنگ نارنجی برند درمی‌آید.",
  },
  {
    id: "x6",
    no: 6,
    name: "دکمهٔ متنی «بستن»",
    tag: "واضح‌ترین",
    place: "گوشهٔ پایین-چپ",
    look: "دکمهٔ کوچک کادردار با آیکون ضربدر و کلمهٔ «بستن».",
    note: "برای کاربر تازه‌کار و صفحه‌خوان از همه روشن‌تر است؛ کمی جای بیشتری می‌خواهد.",
  },
  {
    id: "x7",
    no: 7,
    name: "هم‌ردیف عنوان",
    tag: "مرتب با متن",
    place: "انتهای خط عنوان (سمت چپ)",
    look: "ضربدر داخل ردیف عنوان می‌نشیند، نه شناور روی کارت؛ توضیح زیر آن تمام عرض را دارد.",
    note: "با عنوان بلند یا کوتاه همیشه هم‌خط می‌ماند و هرگز با توضیح قاطی نمی‌شود.",
  },
  {
    id: "x8",
    no: 8,
    name: "ضربدر خالص ۸-بیتی",
    tag: "خالص ۸-بیتی",
    place: "گوشهٔ بالا-چپ، بدون کادر",
    look: "ضربدر پله‌ای از مربع‌های تیز، بدون آیکون نرم؛ با هاور نارنجی می‌شود.",
    note: "بیشترین حس رترو را دارد؛ یک‌کم غیررسمی‌تر از دکمهٔ کادردار است.",
  },
  {
    id: "x9",
    no: 9,
    name: "مخفی تا هاور و فوکوس",
    tag: "کم‌شلوغ‌ترین",
    place: "گوشهٔ بالا-چپ، نامرئی در حالت عادی",
    look: "در حالت عادی چیزی دیده نمی‌شود؛ با هاور روی نوتیف یا فوکوس کیبورد ظاهر می‌شود.",
    note: "تمیزترین نمای کارت، ولی روی موبایل که هاور نیست ضربدر دیده نمی‌شود؛ باید با لمس فعال شود.",
  },
  {
    id: "x10",
    no: 10,
    name: "دکمهٔ بیرون‌زده روی گوشه",
    tag: "انتخاب نهایی",
    place: "گوشهٔ بالا-چپ، کمی بیرون از کادر",
    look: "مربع نارنجی با سایهٔ سخت که نصفش روی گوشهٔ کارت نشسته، مثل برچسب.",
    note: "چشم‌گیر و متفاوت؛ برای پیاده‌سازی واقعی باید overflow کارت باز شود.",
  },
];

const PLAY_ORDER = new Map(PROPOSALS.map((proposal, index) => [proposal.id, index]));

type Phase = "idle" | "enter" | "exit";

function PixelXIcon() {
  return (
    <svg className="ta-x-pixel-svg" viewBox="0 0 5 5" aria-hidden="true" shapeRendering="crispEdges">
      {Array.from({ length: 5 }, (_, i) => (
        <rect key={i} x={i} y={i} width="1" height="1" />
      ))}
      {Array.from({ length: 5 }, (_, i) => (
        <rect key={`b${i}`} x={4 - i} y={i} width="1" height="1" />
      ))}
    </svg>
  );
}

function CloseMarkup({ id, onClose }: { id: string; onClose: () => void }): ReactNode {
  return (
    <button
      type="button"
      className={cn("ta-x", `ta-x-${id}`)}
      onClick={onClose}
      aria-label="بستن نوتیفیکیشن"
    >
      {id === "x8" ? (
        <PixelXIcon />
      ) : id === "x6" ? (
        <>
          <X aria-hidden="true" strokeWidth={2.25} />
          <span>بستن</span>
        </>
      ) : (
        <X aria-hidden="true" strokeWidth={2.25} />
      )}
    </button>
  );
}

function ProposalCard({
  proposal,
  speed,
  playAllToken,
}: {
  proposal: CloseProposal;
  speed: number;
  playAllToken: number;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [run, setRun] = useState(0);
  const phaseRef = useRef<Phase>("idle");
  const timersRef = useRef<number[]>([]);
  const playRef = useRef<() => void>(() => {});

  const setPhaseSafe = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  }, []);

  const startExit = useCallback(() => {
    if (phaseRef.current !== "enter") return;
    clearTimers();
    setPhaseSafe("exit");
    timersRef.current.push(
      window.setTimeout(() => playRef.current(), Math.round(220 * speed) + 80)
    );
  }, [clearTimers, setPhaseSafe, speed]);

  const play = useCallback(() => {
    clearTimers();
    setPhaseSafe("idle");
    timersRef.current.push(
      window.setTimeout(() => {
        setRun((r) => r + 1);
        setPhaseSafe("enter");
        timersRef.current.push(
          window.setTimeout(startExit, Math.round(TOAST_LIFE_MS * speed))
        );
      }, 30)
    );
  }, [clearTimers, setPhaseSafe, startExit, speed]);

  useEffect(() => {
    playRef.current = play;
  }, [play]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    const t = window.setTimeout(() => playRef.current(), 200);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (playAllToken === 0) return;
    const delay = (PLAY_ORDER.get(proposal.id) ?? 0) * 120 * speed;
    const t = window.setTimeout(play, delay);
    return () => window.clearTimeout(t);
    // playAllToken is the trigger; speed changes must not replay the batch.
  }, [playAllToken]);

  const showing = phase !== "idle";
  const lifeMs = Math.max(1, Math.round(TOAST_LIFE_MS * speed));
  const toastStyle = {
    "--d-enter": `${Math.round(380 * speed)}ms`,
    "--d-exit": `${Math.round(220 * speed)}ms`,
    "--life": `${lifeMs}ms`,
  } as CSSProperties;

  return (
    <article className="flex flex-col border-2 border-edge bg-card">
      <div className="flex items-start gap-3 border-b-2 border-border p-4">
        <span className="flex h-9 min-w-9 shrink-0 items-center justify-center bg-foreground px-1.5 text-xs font-black text-background">
          خ{faNumber(proposal.no)}
        </span>
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 text-base font-black">
            {proposal.name}
            {proposal.tag && (
              <span className="border border-gold bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-[#7a5c1e] max-lg:text-[#E8C97A]">
                {proposal.tag}
              </span>
            )}
          </h3>
          <dl className="mt-1.5 space-y-0.5 text-[11px] leading-5 text-muted-foreground">
            <div>
              <dt className="inline font-bold text-foreground">جا:</dt>{" "}
              <dd className="inline">{proposal.place}</dd>
            </div>
            <div>
              <dt className="inline font-bold text-foreground">ظاهر:</dt>{" "}
              <dd className="inline">{proposal.look}</dd>
            </div>
            <div>
              <dt className="inline font-bold text-foreground">نکته:</dt>{" "}
              <dd className="inline">{proposal.note}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="p-4 pb-0">
        <div className="ta-stage">
          <span className="ta-stage-tag">پ۶ + نوار ن۳ · گوشهٔ پایین-راست</span>
          <div className="ta-perspective">
            {showing && (
              <div
                key={run}
                data-variant={proposal.id}
                className={cn(
                  "ta-toast ta-pixel",
                  `ta-toast-${proposal.id}`,
                  phase === "enter"
                    ? "ta-enter ta-enter-px-tilt"
                    : "ta-exit ta-exit-px-tilt"
                )}
                style={toastStyle}
              >
                <span className="ta-pbar ta-pbar-side" aria-hidden="true">
                  <span className="ta-pbar-fill" />
                </span>

                {proposal.id === "x7" ? (
                  <div className="ta-toast-inner ta-inner-inline">
                    <div className="ta-title-row">
                      <p className="ta-title">{SAMPLE.title}</p>
                      <button
                        type="button"
                        className="ta-x ta-x-x7"
                        onClick={startExit}
                        aria-label="بستن نوتیفیکیشن"
                      >
                        <X aria-hidden="true" strokeWidth={2.25} />
                      </button>
                    </div>
                    <p className="ta-desc">{SAMPLE.description}</p>
                  </div>
                ) : (
                  <>
                    <div className="ta-toast-inner">
                      <p className="ta-title">{SAMPLE.title}</p>
                      <p className="ta-desc">{SAMPLE.description}</p>
                    </div>
                    <CloseMarkup id={proposal.id} onClose={startExit} />
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 p-4">
        <Button
          type="button"
          size="sm"
          variant={phase === "enter" ? "outline" : "default"}
          onClick={phase === "enter" ? startExit : play}
          className="h-9 border-2 border-edge px-4 font-bold"
        >
          {phase === "enter" ? (
            <>
              <X className="size-4" aria-hidden="true" />
              بستن
            </>
          ) : (
            <>
              <Play className="size-4" aria-hidden="true" />
              پخش
            </>
          )}
        </Button>
        <span className="text-[11px] text-muted-foreground" aria-live="polite">
          {phase === "idle"
            ? "برای دیدن دوباره «پخش» را بزن"
            : phase === "enter"
              ? "در حال نمایش — ضربدر داخل کارت را امتحان کن"
              : "در حال خروج"}
        </span>
      </div>
    </article>
  );
}

export function ToastLab() {
  const { toast } = useToast();
  const [speed, setSpeed] = useState(1);
  const [playAllToken, setPlayAllToken] = useState(0);

  function playAll() {
    setPlayAllToken((t) => t + 1);
  }

  function showRealToast() {
    toast(SAMPLE);
  }

  return (
    <main className="min-h-screen bg-background pb-20 text-foreground">
      <header className="border-b-2 border-edge bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <a href="/" className="flex min-w-0 items-center gap-2 hover:text-primary">
            <Logo className="h-6 w-auto shrink-0" />
            <span className="truncate text-xs font-bold text-muted-foreground">
              / آزمایشگاه جای دکمهٔ بستن نوتیفیکیشن
            </span>
          </a>
          <a
            href="/"
            className="shrink-0 border-2 border-edge px-3 py-1.5 text-xs font-bold transition-colors hover:bg-muted"
          >
            بازگشت به سایت
          </a>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 pt-10">
        <p className="text-xs font-bold text-gold">آزمایشگاه رابط</p>
        <h1 className="mt-2 text-3xl font-black leading-tight md:text-4xl">
          ضربدر بستن نوتیفیکیشن کجا باشد؟
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
          حالا که نوار پیشرفت عمودی لبهٔ راست اضافه شده، ضربدر گوشهٔ بالا-راست چسبیده به
          نوار نشسته و شلوغ به نظر می‌رسد. ده پیشنهاد برای جای دکمهٔ بستن روی نوتیف نهایی
          می‌بینی: همه با همان انیمیشن پ۶ و همان نوار ن۳، عمر واقعی ۵ ثانیه و حلقهٔ خودکار
          باز و بسته می‌شوند. ضربدر داخل هر کارت واقعاً کار می‌کند و با کلیک، نوتیف را همان
          لحظه با خروج پ۶ می‌بندد.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={playAll}
            className="h-10 border-2 border-edge px-5 font-bold"
          >
            <Play className="size-4" aria-hidden="true" />
            پخش همه
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={showRealToast}
            className="h-10 border-2 border-edge px-4 font-bold"
          >
            <Bell className="size-4" aria-hidden="true" />
            نوتیف واقعی (خ۱۰)
          </Button>
          <div
            role="group"
            aria-label="سرعت نمایش"
            className="inline-flex h-10 items-center border-2 border-edge bg-card text-xs font-bold"
          >
            <button
              type="button"
              aria-pressed={speed === 1}
              onClick={() => setSpeed(1)}
              className={cn(
                "h-full px-3 transition-colors",
                speed === 1 ? "bg-foreground text-background" : "hover:bg-muted"
              )}
            >
              عادی
            </button>
            <button
              type="button"
              aria-pressed={speed !== 1}
              onClick={() => setSpeed(1.8)}
              className={cn(
                "h-full border-r-2 border-edge px-3 transition-colors",
                speed !== 1 ? "bg-foreground text-background" : "hover:bg-muted"
              )}
            >
              آهسته
            </button>
          </div>
        </div>
        <p className="mt-3 text-xs leading-6 text-muted-foreground">
          برای دیدن حالت هاور و فوکوس ضربدر، نشانگر را روی خود نوتیف ببر یا با Tab روی دکمه
          برو؛ در سرعت «آهسته» وقت بیشتری داری. نتیجهٔ انتخاب «خ۱۰» است و روی نوتیف‌های
          واقعی اعمال شده؛ دکمهٔ «نوتیف واقعی» همان را نشان می‌دهد.
        </p>
      </section>

      <div className="mx-auto mt-10 max-w-6xl space-y-12 px-4">
        <section aria-labelledby="group-close">
          <div className="border-s-4 border-gold ps-3">
            <h2 id="group-close" className="text-xl font-black md:text-2xl">
              جای ضربدر روی نوتیف نهایی (پ۶ + ن۳)
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              ۱۰ پیشنهاد با نشان «خ»؛ همه در حلقهٔ باز و بسته شدن‌اند و نوار پیشرفتشان دقیقاً
              به اندازهٔ عمر کارت است.
            </p>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {PROPOSALS.map((proposal) => (
              <ProposalCard
                key={proposal.id}
                proposal={proposal}
                speed={speed}
                playAllToken={playAllToken}
              />
            ))}
          </div>
        </section>

        <section className="border-2 border-edge bg-card p-6">
          <p className="text-xs font-bold text-gold">جمع‌بندی</p>
          <h2 className="mt-1 text-2xl font-black">پیشنهاد من برای جای ضربدر</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="border-2 border-gold bg-gold/10 p-4">
              <p className="text-sm font-black">نتیجهٔ انتخاب: خ۱۰ — دکمهٔ بیرون‌زده روی گوشه</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                دکمهٔ نارنجی ۲۸پیکسلی با سایهٔ سخت روی گوشهٔ بالا-چپ نوتیف‌های واقعی اعمال
                شد؛ با هاور برعکس می‌شود، در پیام‌های خطا روشن با ضربدر قرمز تیره نمایش داده
                می‌شود و از نوار پیشرفت لبهٔ راست فاصله دارد.
              </p>
            </div>
            <div className="border border-border bg-muted/50 p-4">
              <p className="text-sm font-black">راحت‌ترین کلیک: خ۳ — مربع وسط-چپ</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                دکمه در ارتفاع وسط لبهٔ چپ می‌نشیند؛ برای ماوس و انگشت راحت‌تر است و چون
                نوار پیشرفت در سمت راست است، تعادل بصری خوبی می‌سازد.
              </p>
            </div>
            <div className="border border-border bg-muted/50 p-4">
              <p className="text-sm font-black">قرینه و خاص: خ۴ — ریل چپ</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                «سمت راست زمان، سمت چپ بستن»؛ ایدهٔ قرینه‌ای قشنگی است و کل ستون قابل کلیک
                است، ولی کمی از عرض متن را می‌گیرد و ممکن است کنار نوار راست شلوغ شود.
              </p>
            </div>
            <div className="border border-border bg-muted/50 p-4">
              <p className="text-sm font-black">روشن‌ترین: خ۶ — دکمهٔ «بستن»</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                آیکون به‌همراه کلمهٔ «بستن»؛ برای کاربر تازه‌وارد و صفحه‌خوان از همه واضح‌تر
                است، به شرطی که با توضیح‌های طولانی‌تر جا کم نیاورد.
              </p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            نکته‌ها: در همهٔ کارت‌ها نوار پیشرفت ن۳ روی لبهٔ راست کار می‌کند و ضربدر به سمت
            چپ منتقل شده تا با آن فاصله بگیرد. نتیجهٔ انتخاب «خ۱۰» است و روی نوتیف‌های واقعی
            اعمال شده؛ با هاور، فوکوس کیبورد، حالت خطا (قرمز)، تم روشن و تیره و موبایل بررسی
            شد. دکمهٔ «نوتیف واقعی» همان نوتیف نهایی را نشان می‌دهد.
          </p>
        </section>
      </div>
    </main>
  );
}
