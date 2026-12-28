"use client";

// مُنت‌آموز — P99 (ADR-0026) — community feedback card at the end of a pamphlet.
// Flow (owner decision, lab 2026-12-27): step 1 «کمکت کرد؟» always; step 2
// «واقعاً مال کدوم درسه؟» only when the pamphlet has a «نمی‌دانم» field or the
// votes conflict with the stored value; step 3 (difficulty / method / flaws)
// optional behind «بیشتر بگو». Every vote needs the reading witness
// (30s or 15% scroll) and is editable forever. Author/admin instead see the
// pending-suggestion banner.

import { Check, ChevronDown, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import {
  FEEDBACK_QUESTIONS,
  FEEDBACK_QUESTION_KEYS,
  PAMPHLET_UNKNOWN_BADGE,
  type FeedbackQuestionKey,
} from "@/lib/constants";
import { faNumber, faPercent } from "@/lib/format";
import type { FeedbackSuggestion, PamphletDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useEduStore } from "./store";

/** جمع‌بندی عمومی (بعد از ۳ رأی معتبر) به شکل یک خط. */
function summaryLine(label: string, top: string | null, topPercent: number | null): string {
  if (!top || topPercent === null) return "";
  return `${faPercent(topPercent)} گفتند ${label}: ${top}`;
}

const SUMMARY_TITLES: Record<string, string> = {
  HELPFUL: "کمکی‌بودن",
  SUBJECT: "درس",
  DIFFICULTY: "سطح",
  METHOD: "روش تدریس",
  FLAWS: "ایراد",
};

export function PamphletFeedbackCard({
  pamphlet,
  onVoted,
}: {
  pamphlet: PamphletDetail;
  onVoted: () => void;
}) {
  const { user, openAuth } = useEduStore();
  const p = pamphlet;
  const isAuthorOrAdmin = p.isMine || pamphlet.feedbackDistribution !== null && pamphlet.feedbackDistribution !== undefined;

  // reading witness (P99): 30s OR 15% scroll qualifies the vote
  const secondsRef = useRef(0);
  const scrollRef = useRef(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      if (max > 0) {
        const pct = Math.min(100, Math.round(((window.scrollY + window.innerHeight) / doc.scrollHeight) * 100));
        scrollRef.current = Math.max(scrollRef.current, pct);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const myAnswers = p.feedback?.myAnswers ?? {};
  const hasAny = FEEDBACK_QUESTION_KEYS.some((k) => myAnswers[k] !== undefined);
  const [expanded, setExpanded] = useState(false); // گام ۳ «بیشتر بگو»
  const [draft, setDraft] = useState<Record<string, string | string[] | undefined>>({});
  const [busy, setBusy] = useState<FeedbackQuestionKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  // گام ۲ فقط وقتی جزوه فیلد «نمی‌دانم» دارد یا رأی‌ها با مقدار ثبت‌شده تناقض دارند
  const hasUnknown = p.subject === null || p.teachingMethod === null || p.difficulty === null;
  const conflicts = p.feedback?.conflicts ?? [];
  const needsSubject = hasUnknown || conflicts.includes("subject");

  // دعوت نرم: بعد از ~۲ دقیقه مطالعه، هر جزوه حداکثر یک‌بار تا ثبت یا رد
  const [inviteDismissed, setInviteDismissed] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const showInvite =
    !!user && !hasAny && !inviteDismissed && seconds >= 120 && scrollRef.current >= 0;

  const submit = useCallback(
    async (key: FeedbackQuestionKey, value: string | string[]) => {
      if (!user) {
        openAuth("برای رأی دادن به جزوه ابتدا وارد حساب کاربری شوید.");
        return;
      }
      setBusy(key);
      setError(null);
      try {
        await api(`/pamphlets/${p.id}/feedback`, {
          method: "POST",
          json: {
            questionKey: key,
            value,
            evidence: { readingSeconds: secondsRef.current, scrollPercent: scrollRef.current },
          },
        });
        setDraft((d) => ({ ...d, [key]: undefined }));
        onVoted();
      } catch (e) {
        setError(e instanceof Error ? e.message : "ثبت رأی ناموفق بود");
      } finally {
        setBusy(null);
      }
    },
    [user, openAuth, p.id, onVoted]
  );

  const summary = p.feedback?.summary ?? [];

  // aggregate line lives here too: the one-liner under the title chips is
  // rendered by the parent; this card shows the same data compactly
  return (
    <>
      {showInvite && (
        <div className="fixed inset-x-0 bottom-16 z-40 flex justify-center px-4 lg:bottom-6">
          <div className="flex items-center gap-2 border-2 border-[#dd614c]/60 bg-card px-4 py-2 shadow-[4px_4px_0_0_#DD614C]">
            <button
              type="button"
              onClick={() => {
                cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                setInviteDismissed(true);
              }}
              className="text-sm font-black text-[#dd614c]"
            >
              یک سؤال ازت داریم، بزن اینجا
            </button>
            <button
              type="button"
              aria-label="بستن دعوت"
              onClick={() => setInviteDismissed(true)}
              className="rounded p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {isAuthorOrAdmin ? (
        <AuthorFeedbackPanel pamphlet={p} onResolved={onVoted} />
      ) : (
        <div ref={cardRef} className="border-2 border-edge bg-card p-4 sm:p-5">
          {/* جمع‌بندی عمومی (≥۳ رأی معتبر) */}
          {summary.length > 0 && (
            <div className="mb-3 space-y-1 border-b-2 border-border pb-3">
              {summary.map((s) => (
                <p key={s.questionKey} className="text-[13px] font-bold text-foreground/90">
                  {faNumber(s.validCount)} رأی معتبر — {faPercent(s.topPercent ?? 0)} گفتند{" "}
                  {s.questionKey === "SUBJECT"
                    ? `این جزوه ${s.top}ه`
                    : s.questionKey === "HELPFUL"
                      ? "این جزوه کمکت کرد"
                      : `${SUMMARY_TITLES[s.questionKey]}: ${s.top}`}
                  {s.questionKey === "SUBJECT" && (s.unsureCount ?? 0) > 0
                    ? ` · ${faNumber(s.unsureCount ?? 0)} نفر هنوز مطمئن نیستند`
                    : ""}
                </p>
              ))}
            </div>
          )}

          {!user && (
            <p className="text-sm text-muted-foreground">
              خواننده‌های جزوه با چند سؤال کوتاه به بهترشدن همهٔ جزوه‌ها کمک می‌کنند. برای رأی دادن{" "}
              <button
                type="button"
                className="font-black text-primary underline"
                onClick={() => openAuth("برای رأی دادن به جزوه ابتدا وارد حساب کاربری شوید.")}
              >
                وارد حساب کاربری شو
              </button>
              .
            </p>
          )}

          {user && (
            <>
              {/* گام ۱ — همیشه */}
              <FeedbackQuestion
                defKey="HELPFUL"
                myAnswer={myAnswers.HELPFUL}
                draft={draft.HELPFUL}
                busy={busy === "HELPFUL"}
                onPick={(v) => submit("HELPFUL", v)}
                currentLabel={(v) => (v === "بله" ? "گفتی کمک کرد" : "گفتی کمک نکرد")}
              />

              {/* گام ۲ — فقط در صورت نیاز */}
              {needsSubject && (
                <FeedbackQuestion
                  defKey="SUBJECT"
                  myAnswer={myAnswers.SUBJECT}
                  draft={draft.SUBJECT}
                  busy={busy === "SUBJECT"}
                  onPick={(v) => submit("SUBJECT", v)}
                  hint={`آپلودکننده درسش را نمی‌دانست — ${PAMPHLET_UNKNOWN_BADGE}`}
                  currentLabel={(v) => `گفتی این جزوه ${v}ه`}
                  chipClass="border-edge bg-background hover:border-[#dd614c] hover:bg-[#dd614c]/10"
                />
              )}

              {/* گام ۳ — اختیاری پشت «بیشتر بگو» */}
              {!expanded ? (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="mt-3 flex items-center gap-1 text-[13px] font-black text-muted-foreground hover:text-foreground"
                >
                  <ChevronDown className="size-4" aria-hidden="true" /> بیشتر بگو (سطح، روش، ایرادها)
                </button>
              ) : (
                <div className="mt-4 space-y-4 border-t-2 border-border pt-4">
                  <FeedbackQuestion
                    defKey="DIFFICULTY"
                    myAnswer={myAnswers.DIFFICULTY}
                    draft={draft.DIFFICULTY}
                    busy={busy === "DIFFICULTY"}
                    onPick={(v) => submit("DIFFICULTY", v)}
                    hint={p.difficulty ? `نوشتهٔ جزوه: ${p.difficulty}` : undefined}
                    chipClass="border-edge bg-background hover:border-[#dd614c] hover:bg-[#dd614c]/10"
                  />
                  <FeedbackQuestion
                    defKey="METHOD"
                    myAnswer={myAnswers.METHOD}
                    draft={draft.METHOD}
                    busy={busy === "METHOD"}
                    onPick={(v) => submit("METHOD", v)}
                    hint={p.teachingMethod ? `نوشتهٔ جزوه: ${p.teachingMethod}` : undefined}
                    chipClass="border-edge bg-background hover:border-[#dd614c] hover:bg-[#dd614c]/10"
                  />
                  <FeedbackFlaws
                    myAnswer={myAnswers.FLAWS}
                    draft={draft.FLAWS}
                    busy={busy === "FLAWS"}
                    onSubmit={(v) => submit("FLAWS", v)}
                  />
                </div>
              )}
              {error && (
                <p className="mt-2 text-xs font-bold text-danger" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

// ---------- one single-choice question ----------

function FeedbackQuestion({
  defKey,
  myAnswer,
  draft,
  busy,
  onPick,
  hint,
  currentLabel,
  chipClass,
}: {
  defKey: FeedbackQuestionKey;
  myAnswer: string | string[] | undefined;
  draft: string | string[] | undefined;
  busy: boolean;
  onPick: (value: string) => void;
  hint?: string;
  currentLabel?: (value: string) => string;
  chipClass?: string;
}) {
  const def = FEEDBACK_QUESTIONS[defKey];
  const answered = typeof myAnswer === "string" ? myAnswer : undefined;
  const pending = typeof draft === "string" ? draft : undefined;
  const active = pending ?? answered;
  return (
    <div className="mt-3">
      <p className="text-sm font-black">{def.label}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {def.options.map((o) => (
          <button
            key={o}
            type="button"
            disabled={busy}
            onClick={() => onPick(o)}
            className={cn(
              "rounded-lg border-2 px-3 py-1.5 text-[13px] font-bold transition-colors disabled:opacity-50",
              active === o
                ? "border-[#dd614c] bg-[#dd614c]/10 font-black text-[#dd614c]"
                : (chipClass ?? "border-edge bg-background hover:border-foreground/40")
            )}
          >
            {active === o && <Check className="ms-1 inline size-3.5" aria-hidden="true" />}
            {o}
          </button>
        ))}
      </div>
      {answered && !pending && currentLabel && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          {currentLabel(answered)} — رأیت تا همیشه قابل ویرایش است (همین دکمه‌ها).
        </p>
      )}
    </div>
  );
}

// ---------- multi-select flaws ----------

function FeedbackFlaws({
  myAnswer,
  draft,
  busy,
  onSubmit,
}: {
  myAnswer: string | string[] | undefined;
  draft: string | string[] | undefined;
  busy: boolean;
  onSubmit: (value: string[]) => void;
}) {
  const def = FEEDBACK_QUESTIONS.FLAWS;
  const answered = Array.isArray(myAnswer) ? myAnswer : [];
  const [picked, setPicked] = useState<string[]>([]);
  const active = draft !== undefined ? (Array.isArray(draft) ? draft : []) : answered;
  const selected = picked.length > 0 ? picked : active;
  const dirty = picked.length > 0;
  return (
    <div>
      <p className="text-sm font-black">{def.label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {def.options.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() =>
              setPicked((prev) => (prev.includes(o) ? prev.filter((x) => x !== o) : [...prev, o]))
            }
            className={cn(
              "rounded-lg border-2 px-3 py-1.5 text-[13px] font-bold transition-colors",
              selected.includes(o)
                ? "border-[#dd614c] bg-[#dd614c]/10 font-black text-[#dd614c]"
                : "border-edge bg-background hover:border-foreground/40"
            )}
          >
            {selected.includes(o) && <Check className="ms-1 inline size-3.5" aria-hidden="true" />}
            {o}
          </button>
        ))}
      </div>
      <Button
        size="sm"
        variant="outline"
        className="mt-2"
        disabled={busy || !dirty}
        onClick={() => {
          onSubmit(selected);
          setPicked([]);
        }}
      >
        ثبت ایرادها
      </Button>
    </div>
  );
}

// ---------- author/admin panel ----------

function AuthorFeedbackPanel({
  pamphlet,
  onResolved,
}: {
  pamphlet: PamphletDetail;
  onResolved: () => void;
}) {
  const suggestions: FeedbackSuggestion[] = pamphlet.feedbackSuggestions ?? [];
  const distribution = pamphlet.feedbackDistribution?.questions ?? [];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function resolve(field: string, accept: boolean) {
    setBusy(field);
    setError(null);
    try {
      await api(`/pamphlets/${pamphlet.id}/feedback/resolve`, {
        method: "POST",
        json: { field, accept },
      });
      onResolved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "عملیات ناموفق بود");
    } finally {
      setBusy(null);
    }
  }

  if (suggestions.length === 0 && distribution.every((q) => q.validCount === 0)) return null;

  return (
    <div className="space-y-3">
      {suggestions.map((s) => (
        <div
          key={s.field}
          className="border-2 border-dashed border-[#dd614c]/60 bg-[#dd614c]/5 p-4"
        >
          <p className="text-sm font-black">
            جامعه می‌گوید «{fieldFa(s.field)}: {s.proposedValue}» ({faNumber(s.validVoteCount)} رأی معتبر)
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            تأیید کنی همان لحظه اعمال می‌شود؛ ۱۴ روز سکوت یعنی خودکار اعمال. رد کنی فقط بعد از ۱۰ رأی تازه دوباره پیشنهاد می‌شود.
          </p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" disabled={busy === s.field} onClick={() => resolve(s.field, true)}>
              تأیید می‌کنم
            </Button>
            <Button size="sm" variant="outline" disabled={busy === s.field} onClick={() => resolve(s.field, false)}>
              نه، رد می‌کنم
            </Button>
          </div>
          {error && (
            <p className="mt-2 text-xs font-bold text-danger" role="alert">
              {error}
            </p>
          )}
        </div>
      ))}
      {distribution.some((q) => q.validCount > 0) && (
        <details className="border-2 border-edge bg-card p-4">
          <summary className="cursor-pointer text-sm font-black">پنل کامل بازخورد (فقط تو می‌بینی)</summary>
          <div className="mt-3 space-y-3 text-[13px]">
            {distribution
              .filter((q) => q.validCount > 0)
              .map((q) => (
                <div key={q.questionKey}>
                  <p className="font-bold">
                    {FEEDBACK_QUESTIONS[q.questionKey].label}{" "}
                    <span className="text-muted-foreground">({faNumber(q.validCount)} رأی معتبر)</span>
                  </p>
                  <ul className="mt-1 space-y-0.5 text-muted-foreground">
                    {Object.entries(q.counts)
                      .sort((a, b) => b[1] - a[1])
                      .map(([option, n]) => (
                        <li key={option}>
                          {option}: <span className="oeg-mono">{faNumber(n)}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
          </div>
        </details>
      )}
    </div>
  );
}

function fieldFa(field: string): string {
  return field === "subject" ? "درس" : field === "teachingMethod" ? "روش تدریس" : "سطح دشواری";
}
