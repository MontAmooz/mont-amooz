/* ==========================================================================
   MONT EDU · Living Library · final hybrid prototype
   Vanilla JS. Renders the shared shell and the five prototype pages.
   Data is MOCK except the fields marked in README.md (§11).
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------ icons */

  var SPRITE = [
    '<svg xmlns="http://www.w3.org/2000/svg" hidden aria-hidden="true" focusable="false">',
    '<symbol id="i-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></symbol>',
    '<symbol id="i-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></symbol>',
    '<symbol id="i-bell" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></symbol>',
    '<symbol id="i-home" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></symbol>',
    '<symbol id="i-book" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></symbol>',
    '<symbol id="i-bookmark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4V3z"/></symbol>',
    '<symbol id="i-cap" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m2 9 10-5 10 5-10 5L2 9z"/><path d="M6 11.5V17c0 1.5 3 3 6 3s6-1.5 6-3v-5.5"/></symbol>',
    '<symbol id="i-calendar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></symbol>',
    '<symbol id="i-user" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></symbol>',
    '<symbol id="i-chevron-right" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></symbol>',
    '<symbol id="i-chevron-left" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></symbol>',
    '<symbol id="i-arrow-right" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16"/><path d="m14 6 6 6-6 6"/></symbol>',
    '<symbol id="i-star" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/></symbol>',
    '<symbol id="i-clock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>',
    '<symbol id="i-download" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m6 10 6 6 6-6"/><path d="M4 20h16"/></symbol>',
    '<symbol id="i-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></symbol>',
    '<symbol id="i-x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></symbol>',
    '<symbol id="i-sliders" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></symbol>',
    '<symbol id="i-branch" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M6 7.5v9"/><path d="M18 16.5V11c0-3.5-5-3.5-9-3.5"/></symbol>',
    '<symbol id="i-fork" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="5" r="2.5"/><circle cx="12" cy="19" r="2.5"/><path d="M6 7.5v2c0 3 6 2 6 7M18 7.5v2c0 3-6 2-6 7"/></symbol>',
    '<symbol id="i-merge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="19" r="2.5"/><circle cx="6" cy="19" r="2.5"/><path d="M6 7.5v9"/><path d="M18 16.5V13c0-4-7-2.5-11.8-6"/></symbol>',
    '<symbol id="i-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></symbol>',
    '<symbol id="i-dots" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></symbol>',
    '<symbol id="i-users" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14a6 6 0 0 1 4 7"/></symbol>',
    '<symbol id="i-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></symbol>',
    '<symbol id="i-history" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></symbol>',
    '<symbol id="i-file" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h4"/><path d="M9 13h6M9 17h6"/></symbol>',
    '<symbol id="i-type" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 6V4h16v2"/><path d="M12 4v16"/><path d="M9 20h6"/></symbol>',
    '<symbol id="i-list" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></symbol>',
    '<symbol id="i-wifi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2.5 9a15 15 0 0 1 19 0"/><path d="M6 12.5a10 10 0 0 1 12 0"/><path d="M9.5 16a5 5 0 0 1 5 0"/><circle cx="12" cy="19.5" r=".8" fill="currentColor" stroke="none"/></symbol>',
    '<symbol id="i-battery" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2" y="8" width="17" height="8" rx="2"/><path d="M22 11v2" stroke-linecap="round"/><rect x="4" y="10" width="12" height="4" fill="currentColor" stroke="none"/></symbol>',
    '<symbol id="i-logo" viewBox="0 0 24 24" fill="none"><path d="M7 8.5v8" stroke="currentColor" stroke-width="2.5" stroke-linecap="square"/><path d="M7 12c0-3.2 11.5-2.4 11.5 4" stroke="currentColor" stroke-width="2.5" stroke-linecap="square"/><circle cx="7" cy="5.75" r="2.6" fill="#DD614C" stroke="currentColor" stroke-width="1.6"/><circle cx="7" cy="18.5" r="2.6" fill="#DD614C" stroke="currentColor" stroke-width="1.6"/><circle cx="18.5" cy="18.5" r="2.6" fill="#DAA144" stroke="currentColor" stroke-width="1.6"/></symbol>',
    '<symbol id="i-refresh" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></symbol>',
    '<symbol id="i-alert" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 21h20L12 3z"/><path d="M12 9v5"/><path d="M12 18h.01"/></symbol>',
    '<symbol id="i-edit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></symbol>',
    '<symbol id="i-shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3z"/><path d="m9 12 2 2 4-4"/></symbol>',
    "</svg>"
  ].join("");

  function icon(name, cls) {
    return '<svg class="' + (cls || "i") + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }

  /* ----------------------------------------------------------------- helpers */

  function fa(n) {
    return String(n).replace(/\d/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[d]; });
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function initials(name) {
    var w = String(name).trim().split(/\s+/).filter(Boolean);
    if (!w.length) return "؟";
    if (w.length === 1) return w[0].slice(0, 2);
    return w[0][0] + " " + w[w.length - 1][0];
  }
  function relative(ts) {
    if (!ts) return "";
    var days = (Date.now() - ts) / 86400000;
    if (days < 1) return "امروز";
    if (days < 2) return "دیروز";
    if (days < 7) return fa(Math.floor(days)) + " روز پیش";
    return fa(Math.max(1, Math.floor(days / 7))) + " هفته پیش";
  }
  function getParam(name) {
    return new URLSearchParams(location.search).get(name) || "";
  }
  function setParams(patch) {
    var url = new URL(location.href);
    Object.keys(patch).forEach(function (k) {
      var v = patch[k];
      if (v === null || v === undefined || v === "") url.searchParams.delete(k);
      else url.searchParams.set(k, v);
    });
    history.replaceState(null, "", url.toString());
  }

  /* -------------------------------------------------------------------- data */

  var GRADES = ["دهم", "یازدهم", "دوازدهم"];
  var SUBJECTS = ["ریاضی", "فیزیک", "شیمی", "زیست‌شناسی", "ادبیات فارسی", "عربی"];
  var CHAPTERS = ["فصل ۱", "فصل ۲", "فصل ۳", "فصل ۴"];

  var PAMPHLETS = [
    {
      id: "p1",
      title: "مشتق و کاربردهایش در حرکت‌شناسی",
      grade: "دوازدهم", subject: "ریاضی", chapter: "فصل ۲",
      author: "مریم منتظری", method: "مفهومی", difficulty: "متوسط",
      rating: 4.8, ratingCount: 36, forks: 12, views: 1240,
      updatedISO: "2026-12-13", updatedLabel: "۲ روز پیش",
      publishedVersion: 4,
      summary: "تصحیح رابطهٔ شتاب لحظه‌ای و افزودن یک مثال حل‌شده.",
      versions: [
        { n: 5, date: "۱۴۰۵/۰۹/۲۳", iso: "2026-12-14", author: "علی رضایی", state: "pending_review", summary: "افزودن شکل دوم و تصحیح یک مثال در بخش تمرین.", changes: [
          { t: "ctx", text: "بخش ۳ · تمرین" },
          { t: "add", text: "شکل ۲: نمودار شتاب–زمان" },
          { t: "del", text: "مثال نادرست دربارهٔ سرعت متوسط" }
        ]},
        { n: 4, date: "۱۴۰۵/۰۹/۲۲", iso: "2026-12-13", author: "مریم منتظری", summary: "تصحیح رابطهٔ شتاب و افزودن مثال حل‌شده.", changes: [
          { t: "ctx", text: "بخش ۲ · شتاب لحظه‌ای" },
          { t: "del", text: "a = Δv / t" },
          { t: "add", text: "a(t) = dv/dt = d²x/dt²" },
          { t: "add", text: "x(t) = x₀ + v₀t + ½at²" }
        ]},
        { n: 3, date: "۱۴۰۵/۰۸/۱۵", iso: "2026-11-06", author: "مریم منتظری", summary: "بازنویسی مقدمه و افزودن تمرین نمودار مکان–زمان.", changes: [
          { t: "ctx", text: "بخش ۱ · مقدمه" },
          { t: "add", text: "نمودار مکان–زمان و معنی شیب مماس" },
          { t: "del", text: "توضیح تکراری دربارهٔ سرعت متوسط" }
        ]},
        { n: 2, date: "۱۴۰۵/۰۷/۰۸", iso: "2026-09-30", author: "علی رضایی", summary: "افزودن شکل نمودار و توضیح شیب مماس.", changes: [
          { t: "add", text: "شکل ۱: مماس بر نمودار مکان–زمان" },
          { t: "add", text: "تمرین کوتاه دربارهٔ جهت شتاب" }
        ]},
        { n: 1, date: "۱۴۰۵/۰۶/۱۱", iso: "2026-09-02", author: "مریم منتظری", summary: "نسخهٔ اولیه؛ ساختار فصل ۲.", changes: [
          { t: "add", text: "ساختار اولیهٔ فصل ۲ و تعریف مشتق" }
        ]}
      ]
    },
    {
      id: "p2",
      title: "جمع‌بندی شیمی ۲: پیوند و ساختار",
      grade: "یازدهم", subject: "شیمی", chapter: "فصل ۳",
      author: "علی رضایی", method: "جمع‌بندی", difficulty: "متوسط",
      rating: 4.6, ratingCount: 21, forks: 7, views: 860,
      updatedISO: "2026-12-10", updatedLabel: "۵ روز پیش",
      publishedVersion: 4,
      summary: "افزودن جدول مقایسهٔ پیوند یونی و کووالانسی.",
      versions: [
        { n: 4, date: "۱۴۰۵/۰۹/۱۹", iso: "2026-12-10", author: "علی رضایی", summary: "افزودن جدول مقایسهٔ پیوند یونی و کووالانسی.", changes: [
          { t: "ctx", text: "بخش ۲ · انواع پیوند" },
          { t: "add", text: "جدول مقایسه: یونی، کووالانسی قطبی و ناقطبی" },
          { t: "del", text: "دو پاراگراف تکراری دربارهٔ الکترونگاتیوی" }
        ]},
        { n: 3, date: "۱۴۰۵/۰۸/۰۲", iso: "2026-10-24", author: "علی رضایی", summary: "بازچینش مثال‌های ساختار لوویس.", changes: [
          { t: "add", text: "سه مثال ساختار لوویس با پاسخ" }
        ]},
        { n: 2, date: "۱۴۰۵/۰۷/۱۴", iso: "2026-10-06", author: "سارا محمدی", summary: "افزودن شکل اوربیتال‌ها و پاک‌سازی متن.", changes: [
          { t: "add", text: "شکل سادهٔ هیبریداسیون sp²" },
          { t: "del", text: "جملهٔ مبهم دربارهٔ «مدار الکترونی»" }
        ]},
        { n: 1, date: "۱۴۰۵/۰۶/۰۳", iso: "2026-08-25", author: "علی رضایی", summary: "نسخهٔ اولیهٔ جمع‌بندی فصل ۳.", changes: [
          { t: "add", text: "نقشهٔ کلی پیوند شیمیایی" }
        ]}
      ]
    },
    {
      id: "p3",
      title: "هندسهٔ تحلیلی: دایره و مماس",
      grade: "دهم", subject: "ریاضی", chapter: "فصل ۱",
      author: "سارا محمدی", method: "مثال‌محور", difficulty: "پیشرفته",
      rating: 4.9, ratingCount: 18, forks: 21, views: 1510,
      updatedISO: "2026-12-01", updatedLabel: "۲ هفته پیش",
      publishedVersion: 2,
      summary: "افزودن اثبات کوتاه برای فاصلهٔ مرکز تا خط مماس.",
      versions: [
        { n: 2, date: "۱۴۰۵/۰۹/۱۰", iso: "2026-12-01", author: "سارا محمدی", summary: "افزودن اثبات کوتاه برای فاصلهٔ مرکز تا خط مماس.", changes: [
          { t: "ctx", text: "بخش ۲ · معادلهٔ مماس" },
          { t: "add", text: "اثبات: فاصلهٔ مرکز از مماس برابر شعاع است" },
          { t: "add", text: "مثال با دایرهٔ x² + y² = 25" }
        ]},
        { n: 1, date: "۱۴۰۵/۰۸/۰۱", iso: "2026-10-23", author: "سارا محمدی", summary: "نسخهٔ اولیه؛ دایره، خط و مماس.", changes: [
          { t: "add", text: "تعریف دایره و معادلهٔ آن" }
        ]}
      ]
    },
    {
      id: "p4",
      title: "فیزیک ۱: حرکت با شتاب ثابت",
      grade: "دهم", subject: "فیزیک", chapter: "فصل ۳",
      author: "مهدی کریمی", method: "حل تمرین", difficulty: "مقدماتی",
      rating: 4.5, ratingCount: 27, forks: 6, views: 990,
      updatedISO: "2026-11-24", updatedLabel: "۳ هفته پیش",
      publishedVersion: 2,
      summary: "افزودن نمودار سرعت–زمان و سه تمرین پایان فصل.",
      versions: [
        { n: 3, date: "۱۴۰۵/۰۹/۱۲", iso: "2026-12-03", author: "سارا محمدی", state: "rejected", rejectReason: "نمودار با داده‌های متن هم‌خوان نبود.", summary: "بازنویسی نمودار سرعت–زمان.", changes: [
          { t: "ctx", text: "بخش ۲ · معادلات حرکت" },
          { t: "del", text: "نمودار سرعت–زمان قدیمی" },
          { t: "add", text: "نمودار بازنویسی‌شده با محورهای اشتباه" }
        ]},
        { n: 2, date: "۱۴۰۵/۰۹/۰۳", iso: "2026-11-24", author: "مهدی کریمی", summary: "افزودن نمودار سرعت–زمان و سه تمرین پایان فصل.", changes: [
          { t: "ctx", text: "بخش ۲ · معادلات حرکت" },
          { t: "add", text: "نمودار سرعت–زمان برای شتاب ثابت" },
          { t: "add", text: "سه تمرین با پاسخ کوتاه" }
        ]},
        { n: 1, date: "۱۴۰۵/۰۷/۲۰", iso: "2026-10-12", author: "مهدی کریمی", summary: "نسخهٔ اولیه؛ مرور حرکت یک‌بعدی.", changes: [
          { t: "add", text: "تعریف جابه‌جایی، سرعت و شتاب" }
        ]}
      ]
    },
    {
      id: "p5",
      title: "زیست‌شناسی ۲: گردش مواد",
      grade: "یازدهم", subject: "زیست‌شناسی", chapter: "فصل ۴",
      author: "مریم منتظری", method: "داستان‌محور", difficulty: "مقدماتی",
      rating: 4.4, ratingCount: 9, forks: 2, views: 420,
      updatedISO: "2026-10-18", updatedLabel: "۲ ماه پیش",
      publishedVersion: 1,
      summary: "نسخهٔ اولیه: قلب، رگ و مسیر گردش خون.",
      versions: [
        { n: 1, date: "۱۴۰۵/۰۷/۲۶", iso: "2026-10-18", author: "مریم منتظری", summary: "نسخهٔ اولیه: قلب، رگ و مسیر گردش خون.", changes: [
          { t: "add", text: "ساختار قلب و تفاوت سرخرگ و سیاهرگ" }
        ]}
      ]
    },
    {
      id: "p6",
      title: "عربی ۳: قواعد فعل ماضی",
      grade: "دوازدهم", subject: "عربی", chapter: "فصل ۱",
      author: "علی رضایی", method: "مثال‌محور", difficulty: "متوسط",
      rating: 4.2, ratingCount: 14, forks: 3, views: 610,
      updatedISO: "2026-11-30", updatedLabel: "۲ هفته پیش",
      publishedVersion: 2,
      summary: "افزودن جدول صرف و دو مثال از متن درس.",
      versions: [
        { n: 2, date: "۱۴۰۵/۰۹/۰۹", iso: "2026-11-30", author: "علی رضایی", summary: "افزودن جدول صرف و دو مثال از متن درس.", changes: [
          { t: "add", text: "جدول صرف فعل ماضی با ضمایر" },
          { t: "add", text: "دو مثال از متن درس ۲" }
        ]},
        { n: 1, date: "۱۴۰۵/۰۸/۱۲", iso: "2026-11-03", author: "علی رضایی", summary: "نسخهٔ اولیه؛ قواعد فعل ماضی.", changes: [
          { t: "add", text: "تعریف فعل ماضی و نشانه‌های آن" }
        ]}
      ]
    },
    {
      id: "p7",
      title: "ادبیات فارسی ۲: تحلیل قصیده",
      grade: "یازدهم", subject: "ادبیات فارسی", chapter: "فصل ۲",
      author: "سارا محمدی", method: "مفهومی", difficulty: "پیشرفته",
      rating: 4.7, ratingCount: 11, forks: 4, views: 730,
      updatedISO: "2026-12-05", updatedLabel: "۱ هفته پیش",
      publishedVersion: 3,
      summary: "افزودن توضیح دربارهٔ ردیف و قافیه در مثال.",
      versions: [
        { n: 3, date: "۱۴۰۵/۰۹/۱۴", iso: "2026-12-05", author: "سارا محمدی", summary: "افزودن توضیح دربارهٔ ردیف و قافیه در مثال.", changes: [
          { t: "ctx", text: "بخش ۲ · ساختار قصیده" },
          { t: "add", text: "تفکیک ردیف از قافیه با یک مثال" }
        ]},
        { n: 2, date: "۱۴۰۵/۰۸/۲۰", iso: "2026-11-11", author: "سارا محمدی", summary: "بازنویسی بخش وزن و افزودن تمرین.", changes: [
          { t: "add", text: "تمرین تشخیص وزن با تقطیع کوتاه" }
        ]},
        { n: 1, date: "۱۴۰۵/۰۷/۰۱", iso: "2026-09-23", author: "سارا محمدی", summary: "نسخهٔ اولیهٔ تحلیل قصیده.", changes: [
          { t: "add", text: "مقدمه‌ای بر ساختار قصیده" }
        ]}
      ]
    }
  ];

  var P = {};
  PAMPHLETS.forEach(function (p) { P[p.id] = p; });

  // Version lifecycle defaults: everything up to publishedVersion is published,
  // anything newer is a submitted version that has not replaced it.
  PAMPHLETS.forEach(function (p) {
    p.versions.sort(function (a, b) { return b.n - a.n; });
    p.versions.forEach(function (v) {
      if (!v.state) v.state = v.n <= p.publishedVersion ? "published" : "pending_review";
      if (v.state === "published" && !v.approvedBy) v.approvedBy = p.author;
    });
  });

  var VERSION_STATE = {
    published: { label: "منتشرشده", cls: "badge-ok" },
    pending_review: { label: "در انتظار بازبینی", cls: "badge-gold" },
    rejected: { label: "ردشده", cls: "badge-danger" },
    draft: { label: "پیش‌نویس", cls: "badge" }
  };

  function publishedOf(p) {
    return p.versions.filter(function (v) { return v.state === "published" && v.n === p.publishedVersion; })[0] ||
      p.versions.filter(function (v) { return v.state === "published"; })[0];
  }
  function latestSubmittedOf(p) { return p.versions[0]; }
  function versionByN(p, n) { return p.versions.filter(function (v) { return v.n === n; })[0]; }

  /* ------------------------------------------------------------------- state */

  var KEY = "mont_living_library_v2";
  var TEXT_PRESETS = [13, 15, 17, 19];
  var DEMO = getParam("demo"); // new | guest | error | loading | empty
  var PERSIST = !DEMO;
  var simulatedLoading = DEMO === "loading";

  function emptyVault() {
    return { saved: [], progress: {}, positions: {}, lastOpened: {}, recent: [], seenVersions: {} };
  }
  function mergeVault(raw, fallback) {
    raw = raw || {};
    return {
      saved: Array.isArray(raw.saved) ? raw.saved.slice() : fallback.saved.slice(),
      progress: Object.assign({}, fallback.progress, raw.progress || {}),
      positions: Object.assign({}, fallback.positions, raw.positions || {}),
      lastOpened: Object.assign({}, fallback.lastOpened, raw.lastOpened || {}),
      recent: Array.isArray(raw.recent) ? raw.recent.slice() : fallback.recent.slice(),
      seenVersions: Object.assign({}, fallback.seenVersions, raw.seenVersions || {})
    };
  }

  var DEFAULT_USER_VAULT = {
    saved: ["p2", "p4"],
    progress: { p1: 62, p3: 28 },
    positions: { p1: { sectionId: "s2", sectionIndex: 1, offset: 80, percent: 40, version: 4, updatedAt: Date.now() - 86400000 } },
    lastOpened: { p1: Date.now() - 86400000 },
    recent: ["p1", "p3", "p2"],
    seenVersions: { p1: 3, p2: 4, p3: 2, p4: 2, p5: 1, p6: 2, p7: 2 }
  };
  var GUEST_SEED = {
    saved: ["p7", "p2"],
    progress: { p6: 15 },
    positions: {},
    lastOpened: { p6: Date.now() - 3600000 },
    recent: ["p6"],
    seenVersions: { p6: 2 }
  };
  var DEFAULTS = Object.assign({ session: "user", guest: emptyVault(), textSize: 15 }, DEFAULT_USER_VAULT);

  function loadState() {
    if (DEMO === "new") return Object.assign({ session: "user", guest: emptyVault(), textSize: 15 }, emptyVault());
    if (DEMO === "guest") return Object.assign({}, DEFAULTS, { session: "guest", guest: mergeVault(GUEST_SEED, emptyVault()) });
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || "{}");
      var base = Object.assign({}, DEFAULTS, raw, {
        session: raw.session === "guest" ? "guest" : "user",
        guest: mergeVault(raw.guest, emptyVault()),
        textSize: raw.textSize || 15
      });
      var user = mergeVault(raw, DEFAULT_USER_VAULT);
      Object.keys(user).forEach(function (k) { base[k] = user[k]; });
      return base;
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULTS));
    }
  }

  var state = loadState();

  function saveState() {
    if (!PERSIST) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage may be full or blocked */ }
  }

  function av() { return state.session === "guest" ? state.guest : state; }
  function isSaved(id) { return av().saved.indexOf(id) >= 0; }
  function progressOf(p) { return av().progress[p.id] || 0; }
  function seenOf(p) { return av().seenVersions[p.id] == null ? p.publishedVersion : av().seenVersions[p.id]; }
  function hasNewVersion(p) { return p.publishedVersion > seenOf(p); }
  function inLibrary(p) { return isSaved(p.id) || progressOf(p) > 0 || av().recent.indexOf(p.id) >= 0; }
  function libraryItems() {
    var items = PAMPHLETS.filter(inLibrary);
    var recent = av().recent;
    return items.sort(function (a, b) {
      var ai = recent.indexOf(a.id), bi = recent.indexOf(b.id);
      if (ai < 0) ai = 99; if (bi < 0) bi = 99;
      return ai - bi;
    });
  }
  function continueItem() {
    var a = av();
    for (var i = 0; i < a.recent.length; i++) if (P[a.recent[i]]) return P[a.recent[i]];
    var opened = Object.keys(a.lastOpened);
    return opened.length ? P[opened[0]] : null;
  }

  function markOpened(p) {
    var a = av();
    a.recent = [p.id].concat(a.recent.filter(function (id) { return id !== p.id; })).slice(0, 6);
    a.lastOpened[p.id] = Date.now();
    saveState();
  }

  /* ---------------------------------------------------------------- shell UI */

  var PAGE = document.body.dataset.page || "home";
  var IS_READER = PAGE === "reader";

  var NAV = [
    { id: "home", label: "خانه", icon: "home", href: "index.html" },
    { id: "library", label: "کتابخانه", icon: "book", href: "library.html" },
    { id: "saved", label: "ذخیره‌شده‌ها", icon: "bookmark", href: "library.html?view=saved" },
    { id: "account", label: "حساب", icon: "user", href: "#account" }
  ];

  function activeNav() {
    if (PAGE === "home") return "home";
    if (PAGE === "library") return getParam("view") === "saved" ? "saved" : "library";
    if (PAGE === "reader" || PAGE === "history" || PAGE === "updates") return "";
    return "";
  }

  function unreadCount() { return libraryItems().filter(hasNewVersion).length; }

  function renderGuestBanner() {
    if (state.session !== "guest") return "";
    return '<div class="guest-banner" role="status">' + icon("user") +
      '<span>مهمان · کتابخانهٔ موقت روی همین دستگاه؛ بین دستگاه‌ها همگام نمی‌شود.</span>' +
      (IS_READER ? "" : '<button data-login>ورود</button>') +
    '</div>';
  }

  function renderTopbar() {
    return '' +
      '<header class="topbar">' +
        '<button class="iconbtn mobile-only" data-open-account aria-label="منو و حساب کاربری">' + icon("menu", "i-lg") + '</button>' +
        '<a class="brand-mini" href="index.html" aria-label="مُنت‌آموز، صفحهٔ اصلی">' +
          '<svg class="logomark" aria-hidden="true"><use href="#i-logo"/></svg>' +
          '<span>مُنت <span>آموز</span></span>' +
        '</a>' +
        '<span class="spacer"></span>' +
        '<a class="iconbtn" href="library.html?focus=search" aria-label="جستجو در کتابخانه">' + icon("search", "i-lg") + '</a>' +
        '<a class="iconbtn" href="updates.html" aria-label="تغییرات نسخه‌ها">' + icon("bell", "i-lg") + (unreadCount() ? '<span class="dot" aria-hidden="true"></span><span class="sr-only">' + fa(unreadCount()) + ' تغییر دیده‌نشده</span>' : '') + '</a>' +
        '<button class="iconbtn desktop-only" data-open-account aria-label="حساب کاربری"><span class="avatar">م م</span></button>' +
      '</header>';
  }

  function renderTabbar() {
    var active = activeNav();
    return '' +
      '<nav class="tabbar" aria-label="ناوبری اصلی">' +
        NAV.map(function (n) {
          var inner = '<span class="tab-ic">' + icon(n.icon) + '</span>' + n.label;
          if (n.id === "account") {
            return '<button class="tab" data-nav="account" data-open-account>' + inner + '</button>';
          }
          return '<a class="tab" data-nav="' + n.id + '" href="' + n.href + '"' + (active === n.id ? ' aria-current="page"' : '') + '>' + inner + '</a>';
        }).join("") +
      '</nav>';
  }

  function syncTabbar() {
    var active = activeNav();
    document.querySelectorAll(".tab").forEach(function (t) {
      if (t.dataset.nav === active) t.setAttribute("aria-current", "page");
      else t.removeAttribute("aria-current");
    });
  }

  function renderAccountSheet() {
    var guest = state.session === "guest";
    var a = av();
    return '' +
      '<dialog class="sheet" id="account-sheet" aria-labelledby="account-title">' +
        '<div class="sheet-head">' +
          '<h2 id="account-title">' + (guest ? "کتابخانهٔ مهمان" : "حساب کاربری") + '</h2>' +
          '<form method="dialog"><button class="iconbtn" aria-label="بستن">' + icon("x", "i-lg") + '</button></form>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<div class="account-row">' +
            '<span class="avatar lg">' + (guest ? "م" : "م م") + '</span>' +
            '<div><strong>' + (guest ? "مهمان" : "مریم منتظری") + '</strong><span>' + (guest ? "کتابخانهٔ موقت · فقط همین دستگاه" : "دانش‌آموز · پایهٔ دوازدهم") + '</span></div>' +
          '</div>' +
          (guest
            ? '<button class="btn btn-primary btn-block mt-16" data-login>ورود و انتقال کتابخانهٔ مهمان</button>' +
              '<p class="sheet-note">ذخیره‌ها و پیشرفت مهمان روی همین دستگاه می‌مانند. پس از ورود، موارد یکتا به حساب منتقل و موارد تکراری بر اساس شناسهٔ جزوه نادیده گرفته می‌شوند.</p>'
            : "") +
          '<div class="textsize-row">' +
            '<span>اندازهٔ متن مطالعه</span>' +
            '<span class="textsize-ctrl">' +
              '<button data-textsize="-1" aria-label="کوچک‌ترکردن متن">−</button>' +
              '<output id="ts-value" aria-live="polite">' + fa(state.textSize) + '</output>' +
              '<button data-textsize="1" aria-label="بزرگ‌ترکردن متن">+</button>' +
            '</span>' +
          '</div>' +
          '<nav class="sheet-links" aria-label="میان‌برهای حساب">' +
            '<a href="library.html">' + icon("book") + ' کتابخانهٔ من <span class="end">' + fa(libraryItems().length) + ' جزوه</span></a>' +
            '<a href="library.html?view=saved">' + icon("bookmark") + ' ذخیره‌شده‌ها <span class="end" data-saved-count">' + fa(a.saved.length) + '</span></a>' +
            '<a href="updates.html">' + icon("history") + ' تغییرات نسخه‌ها <span class="end">' + (unreadCount() ? fa(unreadCount()) + ' تازه' : "بدون تازه") + '</span></a>' +
            (guest ? "" : '<button data-guest>' + icon("user") + ' ادامه به‌عنوان مهمان <span class="end">موقت</span></button>') +
            '<button data-reset>' + icon("refresh") + ' بازنشانی دادهٔ نمونه <span class="end">محلی</span></button>' +
          '</nav>' +
          '<p class="sheet-note">این پنل در نمونهٔ اکتشافی جای صفحهٔ حساب را می‌گیرد. ذخیره‌ها، پیشرفت و نسخه‌های دیده‌شده موقت‌اند و از API واقعی نمی‌آیند. برای دیدن حالت کاربر جدید، صفحه را با <bdi dir="ltr">?demo=new</bdi> و برای مهمان با <bdi dir="ltr">?demo=guest</bdi> باز کنید.</p>' +
        '</div>' +
      '</dialog>';
  }

  function initPageHooks() {
    if (PAGE !== "library") return;
    var fd = document.getElementById("filters-dialog");
    if (fd) fd.addEventListener("cancel", function () { restoreFilters(); });
    if (getParam("focus") === "search") {
      var inp = document.getElementById("lib-search");
      if (inp) inp.focus();
    }
  }

  function loginFromGuest() {
    var g = state.guest;
    var u = state;
    var transferred = 0;
    var duplicates = 0;
    g.saved.forEach(function (id) {
      if (u.saved.indexOf(id) >= 0) duplicates += 1;
      else { u.saved.push(id); transferred += 1; }
    });
    Object.keys(g.progress).forEach(function (id) {
      u.progress[id] = Math.max(u.progress[id] || 0, g.progress[id]);
    });
    Object.keys(g.positions).forEach(function (id) {
      var gp = g.positions[id];
      var up = u.positions[id];
      var gt = gp && typeof gp === "object" ? gp.updatedAt || 0 : 0;
      var ut = up && typeof up === "object" ? up.updatedAt || 0 : 0;
      if (!up || gt > ut) u.positions[id] = gp;
    });
    Object.keys(g.lastOpened).forEach(function (id) {
      u.lastOpened[id] = Math.max(u.lastOpened[id] || 0, g.lastOpened[id]);
    });
    g.recent.forEach(function (id) {
      if (u.recent.indexOf(id) < 0) u.recent.push(id);
    });
    u.recent = u.recent.slice(0, 6);
    Object.keys(g.seenVersions).forEach(function (id) {
      u.seenVersions[id] = Math.max(u.seenVersions[id] || 0, g.seenVersions[id]);
    });
    state.session = "user";
    state.guest = emptyVault();
    saveState();
    renderApp();
    initPageHooks();
    var loginMain = document.getElementById("main");
    if (loginMain) loginMain.focus();
    toast("کتابخانهٔ مهمان منتقل شد: " + fa(transferred) + " جزوه" + (duplicates ? "؛ " + fa(duplicates) + " مورد تکراری نادیده گرفته شد" : ""));
  }

  function switchToGuest() {
    if (state.session === "guest") return;
    state.session = "guest";
    saveState();
    renderApp();
    initPageHooks();
    var guestMain = document.getElementById("main");
    if (guestMain) guestMain.focus();
    toast("حالت مهمان فعال شد؛ کتابخانهٔ موقت روی همین دستگاه است");
  }

  function renderApp() {
    var root = document.getElementById("app");
    var pageClass = IS_READER ? "page reader-page" : "page";
    root.innerHTML = '' +
      '<a class="skip" href="#main">پرش به محتوای اصلی</a>' +
      '<div class="app' + (IS_READER ? " is-reader" : "") + '">' +
        (IS_READER ? renderReaderTop() : renderTopbar()) +
        '<main id="main" class="' + pageClass + '" tabindex="-1">' +
          renderGuestBanner() +
          '<div class="offline-banner" id="offline-banner" role="status"' + (navigator.onLine ? " hidden" : "") + '>' + icon("wifi") + '<span>آفلاین هستی. محتوای بازشده از نسخهٔ ذخیره‌شده خوانده می‌شود و نسخهٔ تازه همگام نمی‌شود.</span></div>' +
          (IS_READER ? renderReaderMain() : '<div class="page-inner">' + renderPage() + '</div>') +
        '</main>' +
        (IS_READER ? "" : renderTabbar()) +
      '</div>' +
      renderAccountSheet() +
      '<div class="toast" id="toast" role="status" aria-live="polite"></div>';
  }

  /* ------------------------------------------------------------- home pieces */

  var shelfKind = "recent";

  function vstrip(p) {
    return '<div class="vstrip" role="img" aria-label="نسخهٔ ' + fa(p.publishedVersion) + '، نسخهٔ منتشرشدهٔ جاری">' +
      '<span class="vnode done"></span><span class="vlink done"></span>' +
      '<span class="vnode current"></span><span class="vlabel now">v' + fa(p.publishedVersion) + '</span>' +
      '</div>';
  }

  function continueHTML() {
    var p = continueItem();
    if (!p) {
      return '<section class="continue" aria-labelledby="continue-empty-title">' +
        '<span class="kicker">ادامهٔ مطالعه</span>' +
        '<h2 id="continue-empty-title">هنوز مطالعه‌ای شروع نکرده‌ای</h2>' +
        '<p class="continue-meta">از کتابخانه یک جزوه انتخاب کن؛ پیشرفتت همین‌جا می‌ماند.</p>' +
        '<div class="continue-foot"><span class="caption">کتابخانه خالی است</span><a class="btn btn-primary btn-sm" href="library.html">رفتن به کتابخانه</a></div>' +
      '</section>';
    }
    var prog = progressOf(p);
    var fresh = hasNewVersion(p);
    return '<a class="continue" href="reader.html?pamphlet=' + p.id + '" aria-label="ادامهٔ خواندن: ' + esc(p.title) + '">' +
      '<div class="continue-top">' +
        '<span class="kicker">ادامهٔ مطالعه</span>' +
        (fresh ? '<span class="badge badge-accent">نسخهٔ تازه</span>' : '<span class="vchip">v' + fa(p.publishedVersion) + ' · منتشرشده</span>') +
      '</div>' +
      '<h2>' + esc(p.title) + '</h2>' +
      '<p class="continue-meta">' + esc(p.grade) + ' · ' + esc(p.subject) + ' · ' + esc(p.chapter) + '</p>' +
      vstrip(p) +
      (prog > 0
        ? '<div class="continue-progress"><span class="progress"><i style="--p:' + prog + '%"></i></span><span class="mono">' + fa(prog) + '٪</span></div>'
        : '<p class="continue-meta">شروع نکرده</p>') +
      '<div class="continue-foot">' +
        '<span class="caption">' + (av().lastOpened[p.id] ? relative(av().lastOpened[p.id]) : "ذخیره‌شده") + ' · ' + esc(p.author) + '</span>' +
        '<span class="btn btn-primary btn-sm">ادامهٔ خواندن ' + icon("chevron-left") + '</span>' +
      '</div>' +
    '</a>';
  }

  function updatesForLibrary() {
    return libraryItems().slice().sort(function (a, b) { return b.updatedISO.localeCompare(a.updatedISO); });
  }

  function updatesStrip() {
    var items = updatesForLibrary().slice(0, 2);
    if (!items.length) {
      return '<div class="section-head"><h2>تغییرات نسخه‌ها</h2></div>' +
        '<p class="muted small mt-8">وقتی جزوه‌ای را به کتابخانه اضافه کنی، نسخه‌های تازه‌اش اینجا دیده می‌شوند.</p>';
    }
    return '<div class="section-head"><h2>تغییرات نسخه‌ها</h2><a class="link" href="updates.html">همه</a></div>' +
      items.map(function (p) {
        var fresh = hasNewVersion(p);
        return '<a class="update-row" href="history.html?pamphlet=' + p.id + '">' +
          '<span class="update-ic">' + icon("branch") + '</span>' +
          '<span class="update-body">' +
            '<span class="update-title">' + esc(p.title) + '</span>' +
            '<span class="update-summary">' + esc(p.summary) + '</span>' +
            '<span class="update-meta"><span class="vchip' + (fresh ? " is-new" : "") + '">v' + fa(p.publishedVersion) + '</span>' + esc(p.updatedLabel) + ' · ' + esc(p.author) + '</span>' +
          '</span>' +
          (fresh ? '<span class="badge badge-accent">تازه</span>' : icon("chevron-left", "i muted")) +
        '</a>';
      }).join("");
  }

  function shelfRows(kind) {
    var items;
    if (kind === "saved") items = PAMPHLETS.filter(function (p) { return isSaved(p.id); });
    else if (kind === "reading") items = PAMPHLETS.filter(function (p) { return progressOf(p) > 0; });
    else items = libraryItems();
    items = items.slice(0, 4);
    if (!items.length) {
      return '<p class="muted small py-12">' +
        (kind === "saved" ? "هنوز جزوه‌ای ذخیره نکرده‌ای." : kind === "reading" ? "هنوز مطالعهٔ نیمه‌کاره‌ای نداری." : "کتابخانه‌ات خالی است.") +
        '</p>';
    }
    return items.map(function (p) {
      var prog = progressOf(p);
      var label = kind === "saved" ? "ذخیره‌شده" : kind === "reading" ? "در حال مطالعه" : (prog ? "در حال مطالعه" : "اخیر");
      return '<div class="shelf-row">' +
        '<a class="shelf-open" href="reader.html?pamphlet=' + p.id + '">' +
          '<span class="shelf-title">' + esc(p.title) + '</span>' +
          '<span class="shelf-meta">' +
            '<span class="badge">' + label + '</span>' +
            '<span class="vchip">v' + fa(p.publishedVersion) + '</span>' +
            (prog ? '<span class="mono">' + fa(prog) + '٪</span>' : '') +
            '<span>' + esc(p.subject) + '</span>' +
          '</span>' +
        '</a>' +
        '<button class="savebtn" data-save="' + p.id + '" aria-pressed="' + isSaved(p.id) + '" aria-label="' + (isSaved(p.id) ? "حذف از ذخیره‌شده‌ها" : "ذخیره در کتابخانه") + '">' + icon("bookmark") + '</button>' +
      '</div>';
    }).join("");
  }

  function shelfHTML() {
    return '<div class="section-head"><h2>کتابخانهٔ من</h2><a class="link" href="library.html">همه</a></div>' +
      '<div class="segmented" role="group" aria-label="نمایش کتابخانه">' +
        [["recent", "اخیر"], ["saved", "ذخیره‌شده"], ["reading", "در حال مطالعه"]].map(function (x) {
          return '<button data-seg="' + x[0] + '" aria-pressed="' + (shelfKind === x[0]) + '">' + x[1] + '</button>';
        }).join("") +
      '</div>' +
      '<div id="shelf-list">' + shelfRows(shelfKind) + '</div>';
  }

  function subjectsHTML() {
    var lib = libraryItems();
    var counts = {};
    lib.forEach(function (p) { counts[p.subject] = (counts[p.subject] || 0) + 1; });
    var subjects = SUBJECTS.filter(function (s) { return counts[s]; }).concat(SUBJECTS.filter(function (s) { return !counts[s]; }));
    return '<div class="section-head"><h2>درس‌های من</h2></div>' +
      '<div class="subjects">' +
        subjects.map(function (s) {
          return '<a class="subject" href="library.html?subject=' + encodeURIComponent(s) + '">' + esc(s) +
            (counts[s] ? '<span class="count">' + fa(counts[s]) + '</span>' : '') + '</a>';
        }).join("") +
      '</div>';
  }

  function renderHome() {
    var lib = libraryItems();
    var cont = continueItem();
    var lastLabel = cont && av().lastOpened[cont.id] ? relative(av().lastOpened[cont.id]) : "بدون سابقهٔ مطالعه";
    return '' +
      '<div class="brandline"><svg class="logomark" aria-hidden="true"><use href="#i-logo"/></svg><span class="wordmark">مُنت <span>آموز</span></span></div>' +
      '<p class="greeting">سلام، مریم</p>' +
      '<h1 class="display">کتابخانهٔ <span class="accent">زندهٔ</span> تو</h1>' +
      '<p class="lede">' + (lib.length ? fa(lib.length) + ' جزوه در کتابخانه؛ آخرین مطالعه: ' + lastLabel + '.' : "هنوز جزوه‌ای در کتابخانه نداری؛ از کتابخانهٔ عمومی شروع کن.") + '</p>' +
      '<div class="home-grid">' +
        '<div class="home-main">' + continueHTML() + updatesStrip() + '</div>' +
        '<aside class="home-aside">' + shelfHTML() + subjectsHTML() + '</aside>' +
      '</div>';
  }

  /* ----------------------------------------------------------------- library */

  var lib = {
    q: getParam("q"),
    grade: getParam("grade"),
    subject: getParam("subject"),
    chapter: getParam("chapter"),
    sort: getParam("sort") || "newest",
    view: getParam("view")
  };

  var filtersSnapshot = null;

  function syncFilterOpts() {
    document.querySelectorAll("[data-opt]").forEach(function (b) {
      b.setAttribute("aria-pressed", String((lib[b.dataset.opt] || "") === b.dataset.value));
    });
  }
  function restoreFilters() {
    if (!filtersSnapshot) return;
    lib.grade = filtersSnapshot.grade;
    lib.subject = filtersSnapshot.subject;
    lib.chapter = filtersSnapshot.chapter;
    lib.view = filtersSnapshot.view;
    filtersSnapshot = null;
    syncFilterOpts();
  }

  function trimmed(s) { return String(s || "").trim(); }

  function filteredPamphlets() {
    var q = trimmed(lib.q).toLowerCase();
    return PAMPHLETS.filter(function (p) {
      if (lib.view === "saved" && !isSaved(p.id)) return false;
      if (lib.grade && p.grade !== lib.grade) return false;
      if (lib.subject && p.subject !== lib.subject) return false;
      if (lib.chapter && p.chapter !== lib.chapter) return false;
      if (q) {
        var hay = [p.title, p.author, p.subject, p.grade, p.chapter, p.summary].join(" ").toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (lib.sort === "rating") return b.rating - a.rating;
      if (lib.sort === "forks") return b.forks - a.forks;
      return b.updatedISO.localeCompare(a.updatedISO);
    });
  }

  function activeFilterList() {
    var out = [];
    if (lib.q) out.push({ k: "q", label: "جستجو: " + lib.q });
    if (lib.grade) out.push({ k: "grade", label: "پایه: " + lib.grade });
    if (lib.subject) out.push({ k: "subject", label: "درس: " + lib.subject });
    if (lib.chapter) out.push({ k: "chapter", label: "فصل: " + lib.chapter });
    if (lib.view === "saved") out.push({ k: "view", label: "ذخیره‌شده‌ها" });
    return out;
  }

  function filterCount() {
    return [lib.grade, lib.subject, lib.chapter, lib.view === "saved" ? "saved" : ""].filter(Boolean).length;
  }

  function pamItem(p) {
    var fresh = hasNewVersion(p);
    return '<article class="p-item">' +
      '<a class="p-open" href="reader.html?pamphlet=' + p.id + '">' +
        '<span class="p-title">' + esc(p.title) + '</span>' +
        '<span class="p-meta">' + esc(p.grade) + ' · ' + esc(p.subject) + ' · ' + esc(p.chapter) + '</span>' +
        '<span class="p-tags">' +
          '<span class="vchip' + (fresh ? " is-new" : "") + '">v' + fa(p.publishedVersion) + ' · منتشرشده</span>' +
          (fresh ? '<span class="badge badge-accent">نسخهٔ تازه</span>' : '') +
          '<span class="badge">' + esc(p.method) + '</span>' +
          '<span class="badge">' + esc(p.difficulty) + '</span>' +
        '</span>' +
        '<span class="p-author"><span class="avatar sm">' + initials(p.author) + '</span>' + esc(p.author) + ' · ' + esc(p.updatedLabel) + ' · ' + fa(p.rating) + ' ★</span>' +
      '</a>' +
      '<button class="savebtn" data-save="' + p.id + '" aria-pressed="' + isSaved(p.id) + '" aria-label="' + (isSaved(p.id) ? "حذف از ذخیره‌شده‌ها" : "ذخیره در کتابخانه") + '">' + icon("bookmark") + '</button>' +
    '</article>';
  }

  function resultsHTML() {
    var items = filteredPamphlets();
    if (DEMO === "error") {
      return '<div class="error-box mt-16"><strong>دریافت جزوه‌ها ناموفق بود</strong><p>اتصال به سرور برقرار نشد. دوباره تلاش کن.</p><button class="btn btn-secondary" data-retry>تلاش مجدد</button></div>';
    }
    if (simulatedLoading) {
      return '<div class="mt-8" aria-label="در حال بارگذاری">' +
        [0, 1, 2, 3].map(function () {
          return '<div class="sk-row"><div class="sk-main"><div class="skeleton sk-line sk-title"></div><div class="skeleton sk-line w40"></div></div><div class="skeleton sk-avatar"></div></div>';
        }).join("") + '</div>';
    }
    if (!items.length) {
      return '<div class="empty mt-16">' +
        '<div class="empty-ic">' + icon("search", "i-lg") + '</div>' +
        '<strong>جزوه‌ای پیدا نشد</strong>' +
        '<p>عبارت جست‌وجو یا فیلترها را تغییر بده. اگر مطمئنی جزوه‌ای هست، بعداً دوباره تلاش کن.</p>' +
        '<button class="btn btn-secondary btn-sm" data-clear-all>پاک‌کردن فیلترها</button>' +
      '</div>';
    }
    return '<div class="p-list">' + items.map(pamItem).join("") + '</div>';
  }

  function activeFiltersHTML() {
    var list = activeFilterList();
    if (!list.length) return "";
    return '<div class="active-filters" aria-label="فیلترهای فعال">' +
      list.map(function (f) {
        return '<button class="af" data-clear="' + f.k + '" aria-label="حذف فیلتر ' + esc(f.label) + '">' + esc(f.label) + icon("x") + '</button>';
      }).join("") +
      '<button class="af" data-clear-all>حذف همه</button>' +
    '</div>';
  }

  function renderLibrary() {
    var items = filteredPamphlets();
    var countText = simulatedLoading ? "در حال دریافت…" : DEMO === "error" ? "دریافت ناموفق" : fa(items.length) + " جزوه";
    return '' +
      '<div class="head-row"><div><h1 class="page-title" id="library-title">کتابخانه</h1><p class="page-sub">جزوه‌های عمومی و کتابخانهٔ شخصی‌ات</p></div><span class="mono">' + fa(PAMPHLETS.length) + ' کل</span></div>' +
      '<div class="searchbar">' + icon("search") +
        '<label class="sr-only" for="lib-search">جست‌وجو در عنوان، نویسنده، درس یا فصل</label>' +
        '<input id="lib-search" type="search" placeholder="جست‌وجو در جزوه‌ها…" value="' + esc(lib.q) + '" aria-keyshortcuts="/">' +
        (lib.q ? '<button class="search-clear" data-clear="q" aria-label="پاک‌کردن جست‌وجو">×</button>' : '') +
      '</div>' +
      '<div class="toolbar">' +
        '<button class="chip" data-open-filters aria-haspopup="dialog">' + icon("sliders") + ' فیلترها' + (filterCount() ? ' <span class="badge badge-accent">' + fa(filterCount()) + '</span>' : '') + '</button>' +
        '<div class="select-wrap"><label class="sr-only" for="sort">مرتب‌سازی</label>' +
          '<select class="select" id="sort">' +
            [["newest", "جدیدترین"], ["rating", "بهترین امتیاز"], ["forks", "بیشترین فورک"]].map(function (o) {
              return '<option value="' + o[0] + '"' + (lib.sort === o[0] ? " selected" : "") + '>' + o[1] + '</option>';
            }).join("") +
          '</select>' +
        '</div>' +
      '</div>' +
      '<div id="active-filters">' + activeFiltersHTML() + '</div>' +
      '<div class="result-line" aria-live="polite"><span id="result-count"><b>' + countText + '</b></span><span>' + (lib.sort === "newest" ? "جدیدترین" : lib.sort === "rating" ? "بهترین امتیاز" : "بیشترین فورک") + '</span></div>' +
      '<div id="results">' + resultsHTML() + '</div>' +
      renderFiltersDialog();
  }

  function renderFiltersDialog() {
    function opts(values, current, key) {
      return values.map(function (v) {
        return '<button class="chip" data-opt="' + key + '" data-value="' + esc(v) + '" aria-pressed="' + (current === v) + '">' + esc(v) + '</button>';
      }).join("");
    }
    return '<dialog class="filters-dialog" id="filters-dialog" aria-labelledby="filters-title">' +
      '<div class="filters-head"><h2 id="filters-title">فیلترها</h2><button class="iconbtn" data-close-filters aria-label="بستن">' + icon("x", "i-lg") + '</button></div>' +
      '<div class="filters-body">' +
        '<div class="filter-group"><h3>پایهٔ تحصیلی</h3><div class="filter-opts">' + opts(GRADES, lib.grade, "grade") + '</div></div>' +
        '<div class="filter-group"><h3>درس</h3><div class="filter-opts">' + opts(SUBJECTS, lib.subject, "subject") + '</div></div>' +
        '<div class="filter-group"><h3>فصل</h3><div class="filter-opts">' + opts(CHAPTERS, lib.chapter, "chapter") + '</div></div>' +
        '<div class="filter-group"><h3>نمایش</h3><div class="filter-opts">' +
          '<button class="chip" data-opt="view" data-value="saved" aria-pressed="' + (lib.view === "saved") + '">فقط ذخیره‌شده‌ها</button>' +
        '</div></div>' +
      '</div>' +
      '<div class="filters-foot"><button class="btn btn-secondary" data-clear-all>پاک‌کردن همه</button><button class="btn btn-primary" data-apply-filters>اعمال فیلترها</button></div>' +
    '</dialog>';
  }

  function refreshLibrary() {
    var res = document.getElementById("results");
    if (res) res.innerHTML = resultsHTML();
    var count = document.getElementById("result-count");
    if (count) count.innerHTML = '<b>' + (simulatedLoading ? "در حال دریافت…" : DEMO === "error" ? "دریافت ناموفق" : fa(filteredPamphlets().length) + " جزوه") + '</b>';
    var chips = document.getElementById("active-filters");
    if (chips) chips.innerHTML = activeFiltersHTML();
    var searchClear = document.querySelector(".search-clear");
    var box = document.querySelector(".searchbar");
    if (box && lib.q && !searchClear) box.insertAdjacentHTML("beforeend", '<button class="search-clear" data-clear="q" aria-label="پاک‌کردن جست‌وجو">×</button>');
    if (box && !lib.q && searchClear) searchClear.remove();
    var filterBtn = document.querySelector("[data-open-filters]");
    if (filterBtn) filterBtn.innerHTML = icon("sliders") + " فیلترها" + (filterCount() ? ' <span class="badge badge-accent">' + fa(filterCount()) + '</span>' : "");
  }

  /* --------------------------------------------------------------- updates */

  var updatesFilter = "all";

  function updatesList() {
    var items = updatesForLibrary();
    if (updatesFilter === "unseen") items = items.filter(hasNewVersion);
    return items;
  }

  function updateCard(p) {
    var fresh = hasNewVersion(p);
    return '<a class="update-card" href="history.html?pamphlet=' + p.id + '">' +
      '<div class="update-card-top">' +
        '<span class="vchip' + (fresh ? " is-new" : "") + '">v' + fa(p.publishedVersion) + ' · منتشرشده</span>' +
        (fresh ? '<span class="badge badge-accent">دیده‌نشده</span>' : '<span class="badge">دیده‌شده</span>') +
      '</div>' +
      '<h2>' + esc(p.title) + '</h2>' +
      '<p>' + esc(p.summary) + '</p>' +
      '<div class="update-card-foot"><span>' + esc(p.updatedLabel) + '</span><span>·</span><span>' + esc(p.author) + '</span><span class="link">تاریخچهٔ تغییرات</span></div>' +
    '</a>';
  }

  function renderUpdates() {
    var items = updatesList();
    return '' +
      '<div class="head-row"><div><h1 class="page-title">تغییرات نسخه‌ها</h1><p class="page-sub">فقط جزوه‌های کتابخانهٔ تو</p></div><span class="mono">' + fa(unreadCount()) + ' تازه</span></div>' +
      '<div class="updates-tools" role="group" aria-label="فیلتر تغییرات">' +
        '<button class="chip" data-updates-filter="all" aria-pressed="' + (updatesFilter === "all") + '">همه</button>' +
        '<button class="chip" data-updates-filter="unseen" aria-pressed="' + (updatesFilter === "unseen") + '">دیده‌نشده</button>' +
        '<span class="flex-1"></span>' +
        (items.length ? '<button class="btn btn-ghost btn-sm" data-mark-all>خواندن همه</button>' : '') +
      '</div>' +
      '<div id="updates-list" class="mt-8">' +
        (items.length ? items.map(updateCard).join("") :
          '<div class="empty mt-12"><div class="empty-ic">' + icon("bell", "i-lg") + '</div><strong>' +
            (updatesForLibrary().length ? "تغییر دیده‌نشده‌ای نمانده" : "کتابخانه‌ات خالی است") +
          '</strong><p>' + (updatesForLibrary().length ? "همهٔ نسخه‌های تازه را دیده‌ای." : "جزوه‌ای به کتابخانه اضافه کن تا تغییرات نسخه‌هایش را اینجا ببینی.") + '</p>' +
          '<a class="btn btn-secondary btn-sm" href="library.html">رفتن به کتابخانه</a></div>') +
      '</div>';
  }

  /* --------------------------------------------------------------- history */

  function historyPamphlet() {
    return P[getParam("pamphlet")] || PAMPHLETS[0];
  }

  var compareFrom = getParam("compareFrom");
  var compareTo = getParam("compareTo");

  function diffHTML(p, fromN, toN) {
    var to = versionByN(p, toN);
    if (!to) return '<p class="muted small">نسخهٔ انتخاب‌شده پیدا نشد.</p>';
    if (to.state !== "published") return '<p class="muted small">فقط نسخه‌های منتشرشده قابل مقایسه‌اند. نسخهٔ ' + fa(toN) + ' در وضعیت «' + (VERSION_STATE[to.state] || VERSION_STATE.draft).label + '» است.</p>';
    var adjacent = toN - fromN === 1;
    var changes = to.changes || [];
    return '<div class="diff">' +
      '<div class="diff-head"><span>v' + fa(fromN) + ' ← v' + fa(toN) + '</span><span>' + (adjacent ? "تغییرات همین نسخه" : "خلاصهٔ نسخهٔ مقصد") + '</span></div>' +
      (adjacent ? "" : '<div class="diff-line ctx">مقایسهٔ بایت‌به‌بایت نسخه‌های غیرمجاور در این نمونه موجود نیست؛ خلاصهٔ نسخهٔ ' + fa(toN) + ' نشان داده می‌شود.</div>') +
      (changes.length
        ? changes.map(function (c) {
            var mark = c.t === "add" ? "+" : c.t === "del" ? "−" : "…";
            return '<div class="diff-line ' + c.t + '"><span class="mark">' + mark + '</span>' + esc(c.text) + '</div>';
          }).join("")
        : '<div class="diff-line ctx">برای این نسخه خلاصهٔ تغییرات ثبت نشده است.</div>') +
    '</div>';
  }

  function stateBadge(v, isCurrent) {
    var s = VERSION_STATE[v.state] || VERSION_STATE.draft;
    return '<span class="badge ' + s.cls + '">' + (isCurrent ? "جاری · " + s.label : s.label) + '</span>';
  }

  function renderHistory() {
    var p = historyPamphlet();
    var versions = p.versions.slice().sort(function (a, b) { return b.n - a.n; });
    var published = versions.filter(function (v) { return v.state === "published"; });
    var current = published[0];
    var prev = published[1];
    var latest = versions[0];
    var fromN = Number(compareFrom) || (prev ? prev.n : current.n);
    var toN = Number(compareTo) || current.n;
    if (!versionByN(p, fromN) || versionByN(p, fromN).state !== "published") fromN = prev ? prev.n : current.n;
    if (!versionByN(p, toN) || versionByN(p, toN).state !== "published") toN = current.n;

    if (versions.length <= 1) {
      return '' +
        '<div class="head-row"><div><h1 class="page-title">تاریخچهٔ نسخه‌ها</h1><p class="page-sub">' + esc(p.title) + '</p></div></div>' +
        '<div class="empty mt-20"><div class="empty-ic">' + icon("history", "i-lg") + '</div><strong>هنوز تاریخچهٔ نسخه ندارد</strong><p>این جزوه فقط یک نسخهٔ منتشرشده دارد. وقتی نسخهٔ تازه‌ای منتشر شود، اینجا با خلاصهٔ تغییرات می‌آید.</p><a class="btn btn-secondary btn-sm" href="reader.html?pamphlet=' + p.id + '">خواندن جزوه</a></div>';
    }

    var latestState = VERSION_STATE[latest.state] || VERSION_STATE.draft;
    return '' +
      '<div class="head-row"><div><h1 class="page-title">تاریخچهٔ نسخه‌ها</h1><p class="page-sub">' + esc(p.title) + '</p></div></div>' +
      '<section class="pamphlet-head" aria-labelledby="history-p-title">' +
        '<h2 id="history-p-title">' + esc(p.title) + '</h2>' +
        '<div class="meta"><span class="badge">' + esc(p.grade) + '</span><span class="badge">' + esc(p.subject) + '</span><span class="badge">' + esc(p.chapter) + '</span><span>' + esc(p.author) + '</span></div>' +
        '<div class="version-facts">' +
          '<div><span>نسخهٔ منتشرشدهٔ جاری</span><b class="mono">v' + fa(current.n) + '</b></div>' +
          '<div><span>آخرین نسخهٔ ارسال‌شده</span><b class="mono">v' + fa(latest.n) + ' · ' + latestState.label + '</b></div>' +
        '</div>' +
        '<div class="current-note"><span class="badge badge-ok">نسخهٔ منتشرشدهٔ جاری</span><div>v' + fa(current.n) + ' · ' + esc(current.summary) + '<br><span class="mono">' + esc(current.date) + ' · ' + esc(current.author) + '</span><br><span class="muted">تأیید: ' + esc(current.approvedBy || "ثبت نشده") + (current.approvedBy === p.author ? ' · انتشار مستقیم نویسنده' : ' · نگهدار مجاز') + '</span></div></div>' +
        '<div class="actions-row"><a class="btn btn-primary btn-sm" href="reader.html?pamphlet=' + p.id + '">خواندن نسخهٔ جاری</a><a class="btn btn-secondary btn-sm" href="updates.html">همهٔ تغییرات</a></div>' +
      '</section>' +
      '<section class="compare" aria-labelledby="compare-title">' +
        '<div class="compare-head"><h2 id="compare-title">مقایسهٔ نسخه‌ها</h2><span class="badge">فقط نسخه‌های منتشرشده</span></div>' +
        '<div class="compare-selects">' +
          '<label>از نسخه<select class="select" id="from-version">' + published.map(function (v) { return '<option value="' + v.n + '"' + (v.n === fromN ? " selected" : "") + '>v' + fa(v.n) + ' · ' + esc(v.date) + '</option>'; }).join("") + '</select></label>' +
          '<label>به نسخه<select class="select" id="to-version">' + published.map(function (v) { return '<option value="' + v.n + '"' + (v.n === toN ? " selected" : "") + '>v' + fa(v.n) + ' · ' + esc(v.date) + '</option>'; }).join("") + '</select></label>' +
        '</div>' +
        '<div id="diff">' + diffHTML(p, fromN, toN) + '</div>' +
      '</section>' +
      '<div class="section-head"><h2>همهٔ نسخه‌ها</h2><span class="mono muted">' + fa(versions.length) + '</span></div>' +
      '<p class="muted small" style="margin-top:2px">پیش‌نویس‌ها فقط برای نویسنده دیده می‌شوند و در این فهرست عمومی نیستند.</p>' +
      '<div class="timeline">' +
        versions.map(function (v) {
          var isCurrent = v.state === "published" && v.n === current.n;
          var publishedVersion = v.state === "published";
          return '<article class="tl-item' + (isCurrent ? " current" : "") + '">' +
            '<div class="tl-head"><span class="vchip' + (isCurrent ? " is-new" : "") + '">v' + fa(v.n) + '</span>' + stateBadge(v, isCurrent) + '<span class="mono">' + esc(v.date) + '</span></div>' +
            '<h3>' + esc(v.summary) + '</h3>' +
            '<p>' + esc(v.author) + ' · ' + (v.changes ? fa(v.changes.length) + ' تغییر ثبت‌شده' : "بدون خلاصهٔ جزئی") + (v.approvedBy ? ' · تأیید: ' + esc(v.approvedBy) : '') + '</p>' +
            (v.state === "pending_review" ? '<p class="muted">در انتظار تأیید نویسنده یا نگهدار مجاز. تا آن زمان نسخهٔ جاری v' + fa(current.n) + ' تغییر نمی‌کند.</p>' : "") +
            (v.state === "rejected" ? '<p class="muted">دلیل رد: ' + esc(v.rejectReason || "ثبت نشده") + '</p>' : "") +
            (publishedVersion ? '<div class="tl-actions">' +
              (isCurrent || v.n <= 1 ? "" : '<button class="btn btn-secondary" data-compare="' + (v.n) + '">مقایسه با نسخهٔ قبل</button>') +
              '<a class="btn btn-ghost" href="reader.html?pamphlet=' + p.id + (isCurrent ? "" : "&version=" + v.n) + '">' + (isCurrent ? "خواندن نسخهٔ جاری" : "خواندن این نسخه") + '</a>' +
            '</div>' : "") +
          '</article>';
        }).join("") +
      '</div>';
  }

  /* ----------------------------------------------------------------- reader */

  function readerPamphlet() {
    return P[getParam("pamphlet")] || continueItem() || PAMPHLETS[0];
  }
  function readerRequest(p) {
    var n = Number(getParam("version"));
    if (!n) return { n: p.publishedVersion, historical: false, blocked: false };
    var v = versionByN(p, n);
    if (!v) return { n: p.publishedVersion, historical: false, blocked: false };
    if (v.state !== "published") return { n: n, historical: false, blocked: true, version: v };
    return { n: n, historical: n < p.publishedVersion, blocked: false, version: v };
  }

  function contentFor(p) {
    var isMath = p.subject === "ریاضی";
    var isPhysics = p.subject === "فیزیک";
    var isChem = p.subject === "شیمی";
    var formula = isMath
      ? "f′(x) = lim_{h→0} (f(x+h) − f(x)) / h"
      : isPhysics
        ? "x(t) = x₀ + v₀t + ½at²"
        : isChem
          ? "2H₂ + O₂ → 2H₂O"
          : "";
    return [
      {
        id: "s1",
        title: "۱. این فصل چه می‌گوید",
        paras: [
          "این جزوه برای مرور " + p.chapter + " از " + p.subject + " پایهٔ " + p.grade + " نوشته شده است. هدف این است که پس از خواندن، بتوانی مسئله‌های مربوط را بدون نگاه‌کردن به حل نمونه توضیح بدهی.",
          "پیش از شروع، یک برگه و مداد بردار. هر بخش را کوتاه بخوان و بعد بدون نگاه‌کردن به متن، ایدهٔ اصلی‌اش را در یک جمله بنویس."
        ]
      },
      {
        id: "s2",
        title: "۲. مفهوم اصلی",
        paras: [
          "هستهٔ این موضوع در " + p.title + " این است که رابطهٔ میان کمیت‌ها را بفهمی، نه اینکه فقط صورت رابطه را حفظ کنی. اگر بتوانی برای هر نماد یک معنای فیزیکی یا هندسی بگویی، در مسئله‌های ترکیبی هم راه را پیدا می‌کنی.",
          "مثال را با یک حالت ساده شروع کن، بعد همان را با داده‌های واقعی‌تر تکرار کن. مقایسهٔ دو حالت نشان می‌دهد کدام بخش رابطه ثابت می‌ماند و کدام بخش به داده وابسته است."
        ],
        formula: formula
      },
      {
        id: "s3",
        title: "۳. تمرین و جمع‌بندی",
        paras: [
          "یک مسئله از " + p.chapter + " انتخاب کن و آن را در سه مرحله حل کن: نوشتن داده‌ها، انتخاب رابطه، و بررسی معنادار بودن جواب. اگر جواب از نظر جهت یا یکا معنادار نبود، رابطه را دوباره بررسی کن.",
          "در پایان، یک جمله بنویس که چه چیزی را قبلاً اشتباه می‌فهمیدی و حالا اصلاح شده است. همان جمله بهترین یادداشت برای مرور بعدی است."
        ],
        list: [
          "داده‌ها و مجهول را جدا بنویس.",
          "یک رابطه انتخاب کن و دلیلش را بگو.",
          "جواب را از نظر یکا و جهت بررسی کن."
        ],
        answer: isMath
          ? "در تمرین مشتق، اگر تابع مکان را x(t) بگیری، مشتق اول سرعت و مشتق دوم شتاب است. پس جواب مسئله باید هم یکا و هم علامت شتاب را داشته باشد."
          : "پاسخ پیشنهادی: ابتدا داده‌ها را مرتب کن، سپس رابطهٔ اصلی همان فصل را بنویس و در آخر جواب را با یک حالت ساده مقایسه کن."
      }
    ];
  }

  function renderReaderTop() {
    var p = readerPamphlet();
    var req = readerRequest(p);
    var v = req.n;
    var historical = req.historical;
    var label = req.blocked ? "v" + fa(v) + " · منتشرنشده" : historical ? "v" + fa(v) + " · نسخهٔ تاریخی" : "v" + fa(v) + " · نسخهٔ منتشرشده";
    return '<header class="reader-top">' +
      '<div class="reader-bar">' +
        '<button class="iconbtn" data-reader-back aria-label="بازگشت">' + icon("chevron-right", "i-lg") + '</button>' +
        '<div class="reader-title"><span class="mono">' + label + '</span><strong>' + esc(p.title) + '</strong></div>' +
        '<button class="iconbtn" data-save="' + p.id + '" aria-pressed="' + isSaved(p.id) + '" aria-label="' + (isSaved(p.id) ? "حذف از ذخیره‌شده‌ها" : "ذخیره در کتابخانه") + '">' + icon("bookmark", "i-lg") + '</button>' +
      '</div>' +
      '<div class="reader-progress" aria-hidden="true"><i id="reader-progress" style="--p:0%"></i></div>' +
    '</header>';
  }

  function renderReaderMain() {
    var p = readerPamphlet();
    var req = readerRequest(p);
    var v = req.n;
    var historical = req.historical;

    if (req.blocked) {
      var st = VERSION_STATE[req.version.state] || VERSION_STATE.pending_review;
      return '<div class="reader-layout"><article class="reader-content">' +
        '<p class="kicker">' + esc(p.subject) + ' · ' + esc(p.grade) + '</p>' +
        '<h1 class="mt-6">نسخهٔ منتشرنشده</h1>' +
        '<div class="version-notice" role="alert"><span class="badge ' + st.cls + '">v' + fa(v) + '</span><div class="notice-body">' +
          '<strong>وضعیت: ' + st.label + '</strong>' +
          '<p>نسخهٔ ' + fa(v) + ' منتشر نشده است و جای نسخهٔ منتشرشدهٔ جاری (v' + fa(p.publishedVersion) + ') را نمی‌گیرد. محتوای آن به‌عنوان نسخهٔ زنده نمایش داده نمی‌شود.</p>' +
          '<div class="notice-actions"><a class="btn btn-primary" href="reader.html?pamphlet=' + p.id + '">خواندن نسخهٔ منتشرشدهٔ جاری</a><a class="btn btn-secondary" href="history.html?pamphlet=' + p.id + '">دیدن تاریخچه</a></div>' +
        '</div></div>' +
      '</article></div>';
    }

    var fresh = hasNewVersion(p) && !historical;
    var sections = contentFor(p);

    return '<div class="reader-layout" id="reader-layout">' +
      '<article class="reader-content" id="reader-content" style="--reader-size:' + state.textSize + 'px">' +
        (historical
          ? '<div class="version-notice" role="status"><span class="badge badge-gold">v' + fa(v) + '</span><div class="notice-body"><strong>نسخهٔ تاریخی</strong><p>این نسخه دیگر جاری نیست؛ نسخهٔ منتشرشدهٔ جاری v' + fa(p.publishedVersion) + ' است. محتوای کامل نسخه‌های قبلی در این نمونه ذخیره نشده و فقط خلاصهٔ تغییرات در تاریخچه دیده می‌شود.</p><div class="notice-actions"><a class="btn btn-secondary" href="reader.html?pamphlet=' + p.id + '">بازگشت به نسخهٔ جاری</a><a class="btn btn-ghost" href="history.html?pamphlet=' + p.id + '">تاریخچه</a></div></div></div>'
          : "") +
        (fresh
          ? '<div class="version-notice" id="new-version-notice" role="status"><span class="badge badge-gold">v' + fa(p.publishedVersion) + '</span><div class="notice-body"><strong>نسخهٔ تازه در دسترس است</strong><p>' + esc(p.summary) + ' جای مطالعهٔ شما حفظ شده است.</p><div class="notice-actions"><a class="btn btn-secondary" data-see-update href="history.html?pamphlet=' + p.id + '">دیدن تغییرات</a><button class="btn btn-ghost" data-dismiss-notice>بعداً</button></div></div></div>'
          : "") +

        '<p class="kicker">' + esc(p.subject) + ' · ' + esc(p.grade) + ' · ' + esc(p.chapter) + '</p>' +
        '<h1 class="mt-6">' + esc(p.title) + '</h1>' +
        '<div class="reader-byline"><span class="avatar sm">' + initials(p.author) + '</span><span>' + esc(p.author) + '</span><span>·</span><span>' + esc(p.updatedLabel) + '</span><span>·</span><span>★ ' + fa(p.rating) + ' (' + fa(p.ratingCount) + ')</span><span class="badge badge-ok">منتشرشده</span></div>' +

        '<div class="source-note">' + icon("wifi") +
          '<span><b data-source-label>' + (navigator.onLine ? "آنلاین" : "آفلاین") + '</b>: ' + (historical ? "نسخهٔ تاریخی v" + fa(v) + "؛ نسخهٔ منتشرشده v" + fa(p.publishedVersion) : "نسخهٔ منتشرشدهٔ جاری v" + fa(p.publishedVersion)) + '. فایل دانلودشده مستقل است و با نسخهٔ تازه به‌روز نمی‌شود.</span>' +
          '<button data-download-note>توضیح دانلود</button>' +
        '</div>' +

        sections.map(function (s) {
          return '<section id="' + s.id + '" aria-labelledby="' + s.id + '-title">' +
            '<h2 id="' + s.id + '-title">' + esc(s.title) + '</h2>' +
            s.paras.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join("") +
            (s.formula ? '<div class="reader-formula" dir="ltr">' + esc(s.formula) + '</div>' : "") +
            (s.list ? '<ul>' + s.list.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join("") + '</ul>' : "") +
            (s.answer ? '<details class="answer"><summary>دیدن پاسخ پیشنهادی</summary><p class="muted">' + esc(s.answer) + '</p></details>' : "") +
          '</section>';
        }).join("") +

        '<div class="section-head"><h2>ادامهٔ مسیر</h2></div>' +
        '<div class="actions-row tight">' +
          '<button class="btn btn-primary" data-next-section>بخش بعدی</button>' +
          '<a class="btn btn-secondary" href="history.html?pamphlet=' + p.id + '">تاریخچهٔ نسخه‌ها</a>' +
        '</div>' +
      '</article>' +

      '<aside class="reader-aside" id="reader-aside" aria-label="فهرست مطالب">' +
        '<div class="toc-panel" id="toc-panel">' +
          '<h2>فهرست مطالب</h2>' +
          sections.map(function (s, i) {
            return '<a href="#' + s.id + '"><span class="mono">' + fa(i + 1) + '</span>' + esc(s.title.replace(/^[۰-۹0-9]+\.\s*/, "")) + '</a>';
          }).join("") +
          '<a href="#s3"><span class="mono">✓</span>جمع‌بندی و تمرین</a>' +
        '</div>' +
      '</aside>' +
    '</div>' +

    '<div class="reader-tools" role="toolbar" aria-label="ابزارهای مطالعه">' +
      '<button data-toggle-toc aria-expanded="false" aria-controls="reader-aside">' + icon("list") + 'فهرست</button>' +
      '<button data-textsize-cycle>' + icon("type") + 'متن · <span class="mono" data-size-label>' + fa(state.textSize) + '</span></button>' +
      '<button data-save="' + p.id + '" aria-pressed="' + isSaved(p.id) + '">' + icon("bookmark") + 'ذخیره</button>' +
      '<a class="reader-tool-link" href="history.html?pamphlet=' + p.id + '">' + icon("history") + 'نسخه‌ها</a>' +
    '</div>';
  }

  function initReader() {
    var p = readerPamphlet();
    var req = readerRequest(p);
    if (req.blocked) return;
    markOpened(p);

    function docTop(el) { return el.getBoundingClientRect().top + window.scrollY; }
    function sectionEls() {
      return Array.prototype.slice.call(document.querySelectorAll('.reader-content section[id^="s"]'));
    }
    function showPositionNotice(msg) {
      var first = document.getElementById("s1");
      if (!first) return;
      var note = document.createElement("div");
      note.className = "position-note";
      note.setAttribute("role", "status");
      note.textContent = msg;
      first.parentNode.insertBefore(note, first);
    }
    function restorePosition() {
      var pos = av().positions[p.id];
      if (!pos) return;
      if (typeof pos === "number") { window.scrollTo(0, pos); return; }
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var el = document.getElementById(pos.sectionId);
      if (el) {
        window.scrollTo(0, Math.min(max, docTop(el) + (pos.offset || 0)));
        return;
      }
      var sections = sectionEls();
      if (!sections.length) {
        window.scrollTo(0, Math.min(max, ((pos.percent || 0) / 100) * max));
        showPositionNotice("بخش قبلی پیدا نشد؛ با درصد پیشرفت قبلی باز شد. پیشرفت شما پاک نشده است.");
        return;
      }
      var idx = Math.min(pos.sectionIndex || 0, sections.length - 1);
      var fallback = sections[idx] || sections[0];
      showPositionNotice("بخش قبلی در نسخهٔ تازه پیدا نشد؛ نزدیک‌ترین بخش باز شد. پیشرفت شما پاک نشده است.");
      window.scrollTo(0, Math.min(max, docTop(fallback)));
    }

    var positionReady = req.n !== p.publishedVersion;
    if (!positionReady) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          restorePosition();
          positionReady = true;
          onScroll();
        });
      });
    }

    var ticking = false;
    function onScroll() {
      if (!positionReady || ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var max = document.documentElement.scrollHeight - window.innerHeight;
        var pct = max > 0 ? Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100))) : 0;
        var bar = document.getElementById("reader-progress");
        if (bar) bar.style.setProperty("--p", pct + "%");
        if (req.n === p.publishedVersion) {
          var sections = sectionEls();
          var y = window.scrollY + 140;
          var chosen = sections[0];
          for (var i = 0; i < sections.length; i++) if (docTop(sections[i]) <= y) chosen = sections[i];
          if (chosen) {
            av().positions[p.id] = {
              sectionId: chosen.id,
              sectionIndex: sections.indexOf(chosen),
              offset: Math.max(0, Math.round(window.scrollY - docTop(chosen))),
              percent: pct,
              version: p.publishedVersion,
              updatedAt: Date.now()
            };
          }
          av().progress[p.id] = pct;
          saveState();
        }
        ticking = false;
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ------------------------------------------------------------------- page */

  function renderPage() {
    if (PAGE === "home") return renderHome();
    if (PAGE === "library") return renderLibrary();
    if (PAGE === "updates") return renderUpdates();
    if (PAGE === "history") return renderHistory();
    return renderHome();
  }

  /* -------------------------------------------------------------- behaviours */

  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("show"); }, 2300);
  }

  function syncSaveButtons(id) {
    var on = isSaved(id);
    document.querySelectorAll('[data-save="' + id + '"]').forEach(function (b) {
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", on ? "حذف از ذخیره‌شده‌ها" : "ذخیره در کتابخانه");
    });
    var count = document.querySelector("[data-saved-count]");
    if (count) count.textContent = fa(av().saved.length);
  }

  function toggleSave(id) {
    var i = av().saved.indexOf(id);
    if (i >= 0) av().saved.splice(i, 1);
    else av().saved.push(id);
    saveState();
    syncSaveButtons(id);
    toast(i >= 0 ? "از ذخیره‌شده‌ها حذف شد" : "در کتابخانه ذخیره شد");
  }

  function applyTextSize() {
    document.querySelectorAll(".reader-content").forEach(function (el) {
      el.style.setProperty("--reader-size", state.textSize + "px");
    });
    document.querySelectorAll("[data-size-label]").forEach(function (el) { el.textContent = fa(state.textSize); });
    var out = document.getElementById("ts-value");
    if (out) out.textContent = fa(state.textSize);
  }

  document.addEventListener("click", function (e) {
    var t = e.target;

    var login = t.closest("[data-login]");
    if (login) { loginFromGuest(); return; }

    var guestBtn = t.closest("[data-guest]");
    if (guestBtn) { switchToGuest(); return; }

    var account = t.closest("[data-open-account]");
    if (account) {
      var sheet = document.getElementById("account-sheet");
      if (sheet && sheet.showModal) sheet.showModal();
      return;
    }

    var save = t.closest("[data-save]");
    if (save) { toggleSave(save.dataset.save); return; }

    var seg = t.closest("[data-seg]");
    if (seg) {
      shelfKind = seg.dataset.seg;
      document.querySelectorAll("[data-seg]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === seg)); });
      var list = document.getElementById("shelf-list");
      if (list) list.innerHTML = shelfRows(shelfKind);
      return;
    }

    var ts = t.closest("[data-textsize], [data-textsize-cycle]");
    if (ts) {
      var idx = TEXT_PRESETS.indexOf(state.textSize);
      if (idx < 0) idx = 1;
      if (ts.hasAttribute("data-textsize-cycle")) {
        state.textSize = TEXT_PRESETS[(idx + 1) % TEXT_PRESETS.length];
      } else {
        var step = Number(ts.dataset.textsize) || 1;
        state.textSize = TEXT_PRESETS[Math.min(TEXT_PRESETS.length - 1, Math.max(0, idx + step))];
      }
      saveState();
      applyTextSize();
      return;
    }

    var reset = t.closest("[data-reset]");
    if (reset) {
      try { localStorage.removeItem(KEY); } catch (e) { /* storage may be blocked */ }
      location.reload();
      return;
    }

    var back = t.closest("[data-reader-back]");
    if (back) {
      if (document.referrer && history.length > 1) history.back();
      else location.href = "library.html";
      return;
    }

    var openFilters = t.closest("[data-open-filters]");
    if (openFilters) {
      var dlg = document.getElementById("filters-dialog");
      filtersSnapshot = { grade: lib.grade, subject: lib.subject, chapter: lib.chapter, view: lib.view };
      syncFilterOpts();
      if (dlg && dlg.showModal) dlg.showModal();
      return;
    }
    var closeFilters = t.closest("[data-close-filters]");
    if (closeFilters) {
      var d1 = document.getElementById("filters-dialog");
      restoreFilters();
      if (d1) d1.close();
      return;
    }
    var opt = t.closest("[data-opt]");
    if (opt) {
      var key = opt.dataset.opt;
      var val = opt.dataset.value;
      var current = lib[key];
      var next = current === val ? "" : val;
      lib[key] = next;
      document.querySelectorAll('[data-opt="' + key + '"]').forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.dataset.value === next));
      });
      return;
    }
    var apply = t.closest("[data-apply-filters]");
    if (apply) {
      filtersSnapshot = null;
      setParams({ grade: lib.grade, subject: lib.subject, chapter: lib.chapter, view: lib.view });
      syncTabbar();
      refreshLibrary();
      var d2 = document.getElementById("filters-dialog");
      if (d2) d2.close();
      toast("فیلترها اعمال شد");
      return;
    }
    var clearAll = t.closest("[data-clear-all]");
    if (clearAll) {
      filtersSnapshot = null;
      lib.grade = lib.subject = lib.chapter = lib.view = "";
      lib.q = "";
      setParams({ grade: "", subject: "", chapter: "", view: "", q: "" });
      syncTabbar();
      refreshLibrary();
      var d3 = document.getElementById("filters-dialog");
      if (d3) d3.close();
      var input = document.getElementById("lib-search");
      if (input) input.value = "";
      return;
    }
    var clear = t.closest("[data-clear]");
    if (clear) {
      var k = clear.dataset.clear;
      lib[k] = "";
      if (k === "view") lib.view = "";
      setParams({ grade: lib.grade, subject: lib.subject, chapter: lib.chapter, view: lib.view, q: lib.q });
      syncTabbar();
      if (k === "q") {
        var inp = document.getElementById("lib-search");
        if (inp) inp.value = "";
      }
      refreshLibrary();
      return;
    }
    var retry = t.closest("[data-retry]");
    if (retry) { location.href = "library.html"; return; }

    var uf = t.closest("[data-updates-filter]");
    if (uf) {
      updatesFilter = uf.dataset.updatesFilter;
      var page = document.querySelector(".page-inner");
      if (page) { page.innerHTML = renderUpdates(); }
      return;
    }
    var markAll = t.closest("[data-mark-all]");
    if (markAll) {
      libraryItems().forEach(function (p) { av().seenVersions[p.id] = p.publishedVersion; });
      saveState();
      var page2 = document.querySelector(".page-inner");
      if (page2) page2.innerHTML = renderUpdates();
      toast("همهٔ تغییرات دیده‌شده شد");
      return;
    }

    var compare = t.closest("[data-compare]");
    if (compare) {
      var n = Number(compare.dataset.compare);
      var fromSel = document.getElementById("from-version");
      var toSel = document.getElementById("to-version");
      if (fromSel && toSel) {
        var opts = Array.prototype.map.call(toSel.options, function (o) { return Number(o.value); });
        var at = opts.indexOf(n);
        var prevN = at > 0 ? opts[at - 1] : n;
        fromSel.value = String(prevN);
        toSel.value = String(n);
        var hp = historyPamphlet();
        var diff = document.getElementById("diff");
        if (diff) diff.innerHTML = diffHTML(hp, prevN, n);
      }
      return;
    }

    var toc = t.closest("[data-toggle-toc]");
    if (toc) {
      var layout = document.getElementById("reader-layout");
      var aside = document.getElementById("reader-aside");
      if (layout && aside) {
        var open = layout.classList.toggle("toc-open");
        toc.setAttribute("aria-expanded", String(open));
        if (open) setTimeout(function () { aside.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
      }
      return;
    }

    var nextSection = t.closest("[data-next-section]");
    if (nextSection) {
      var h2s = Array.prototype.slice.call(document.querySelectorAll(".reader-content h2"));
      var y = window.scrollY + 90;
      var target = h2s.filter(function (h) { return h.getBoundingClientRect().top + window.scrollY > y; })[0];
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
      return;
    }

    var dismiss = t.closest("[data-dismiss-notice]");
    if (dismiss) {
      var notice = document.getElementById("new-version-notice");
      if (notice) notice.hidden = true;
      return;
    }
    var see = t.closest("[data-see-update]");
    if (see) {
      var rp = readerPamphlet();
      av().seenVersions[rp.id] = rp.publishedVersion;
      saveState();
      // let the link navigate
      return;
    }

    var dl = t.closest("[data-download-note]");
    if (dl) { toast("در این نمونه دانلود واقعی نیست؛ در پیاده‌سازی، PDF هر نسخه جدا و به‌روزنشدنی است"); return; }
  });

  document.addEventListener("change", function (e) {
    var sort = e.target.closest("#sort");
    if (sort) {
      lib.sort = sort.value;
      setParams({ sort: lib.sort });
      refreshLibrary();
      var rl = document.querySelector(".result-line span:last-child");
      if (rl) rl.textContent = lib.sort === "newest" ? "جدیدترین" : lib.sort === "rating" ? "بهترین امتیاز" : "بیشترین فورک";
      return;
    }
    if (e.target.id === "from-version" || e.target.id === "to-version") {
      var fromSel = document.getElementById("from-version");
      var toSel = document.getElementById("to-version");
      if (fromSel && toSel) {
        var hp = historyPamphlet();
        var diff = document.getElementById("diff");
        if (diff) diff.innerHTML = diffHTML(hp, Number(fromSel.value), Number(toSel.value));
        setParams({ compareFrom: fromSel.value, compareTo: toSel.value });
      }
      return;
    }
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "lib-search") {
      lib.q = e.target.value;
      refreshLibrary();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      var search = document.getElementById("lib-search");
      if (search) { e.preventDefault(); search.focus(); }
    }
  });

  /* ------------------------------------------------------------------- boot */

  document.body.insertAdjacentHTML("afterbegin", SPRITE);

  if (PAGE === "library" && DEMO === "empty" && !lib.q) lib.q = "ناموجود";
  if (PAGE === "history") {
    var bootHistory = historyPamphlet();
    av().seenVersions[bootHistory.id] = bootHistory.publishedVersion;
    saveState();
  }

  renderApp();

  if (PAGE === "library") {
    initPageHooks();
    if (simulatedLoading) {
      setTimeout(function () {
        simulatedLoading = false;
        var res = document.getElementById("results");
        if (res) res.innerHTML = resultsHTML();
        var count = document.getElementById("result-count");
        if (count) count.innerHTML = '<b>' + fa(filteredPamphlets().length) + ' جزوه</b>';
      }, 900);
    }
  }

  if (PAGE === "reader") initReader();

  window.addEventListener("offline", function () {
    var b = document.getElementById("offline-banner");
    if (b) b.hidden = false;
    var label = document.querySelector("[data-source-label]");
    if (label) label.textContent = "آفلاین";
  });
  window.addEventListener("online", function () {
    var b = document.getElementById("offline-banner");
    if (b) b.hidden = true;
    var label = document.querySelector("[data-source-label]");
    if (label) label.textContent = "آنلاین";
  });

  // on desktop the reader is a single column; the class hook is applied in CSS
})();
