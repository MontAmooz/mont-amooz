// Standalone root-layout failure page (app/global-error.tsx): ships its own
// <html>/<body>, so it keeps only the static service look — real wordmark,
// same palette, same buttons — without importing app chrome or state.

import { House, RotateCcw, ServerCrash } from "lucide-react";
import { ReloadButton } from "./error-actions";
import "./error-screens.css";

export function GlobalErrorScreen() {
  return (
    <div className="err-global err-tone-danger" data-error-screen="global">
      <header className="err-global-head">
        <div className="err-global-wrap err-global-head-row">
          <a href="/" className="err-global-brand" aria-label="مُنت‌آموز — صفحهٔ اصلی">
            <img src="/logo-wordmark.svg" alt="مُنت‌آموز" width={942} height={192} />
          </a>
          <span className="err-global-tag">صفحهٔ اضطراری</span>
        </div>
      </header>

      <main className="err-global-main oeg-grid-bg">
        <div className="err-global-wrap err-global-center">
          <p className="err-overline">⟨ خطای ۵۰۰ · خرابی ریشه ⟩</p>

          <div className="err-stamp" aria-hidden="true">
            <span className="err-stamp-code">۵۰۰</span>
            <span className="err-stamp-side">
              <ServerCrash className="err-stamp-icon" />
              <span className="err-stamp-label oeg-mono" dir="ltr">
                HTTP 500
              </span>
            </span>
          </div>

          <h1 className="err-title">مُنت‌آموز بالا نیامد</h1>
          <p className="err-desc">
            برنامه در بارگذاری اولیه به مشکل خورد. صفحه را دوباره بارگذاری کن؛ اگر باز هم تکرار
            شد، کمی بعد سر بزن.
          </p>

          <div className="err-actions">
            <ReloadButton className="err-btn err-btn-primary">
              <RotateCcw aria-hidden="true" />
              بارگذاری دوباره
            </ReloadButton>
            <a href="/" className="err-btn">
              <House aria-hidden="true" />
              صفحهٔ اصلی
            </a>
          </div>

          <p className="err-global-note">
            این صفحهٔ اضطراری مستقل از چیدمان اصلی نمایش داده می‌شود تا حتی وقتی برنامه خراب است،
            راه برگشت باز بماند.
          </p>
        </div>
      </main>

      <footer className="err-global-foot border-t-2 border-edge bg-ink text-white">
        <div className="err-global-wrap err-global-foot-row">
          <img
            src="/logo-wordmark.svg"
            alt="مُنت‌آموز"
            width={942}
            height={192}
            className="h-6 w-auto"
          />
          <p>کتابخانهٔ زندهٔ جزوه‌های درسی ایران</p>
        </div>
      </footer>
    </div>
  );
}
