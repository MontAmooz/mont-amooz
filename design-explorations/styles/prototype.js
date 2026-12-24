/* MONT EDU — shared prototype behaviour and icon sprite.
   Exploration only: not part of the app build. */

(function () {
  "use strict";

  var SPRITE = [
    '<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true" focusable="false">',
    '<symbol id="i-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></symbol>',
    '<symbol id="i-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></symbol>',
    '<symbol id="i-bell" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></symbol>',
    '<symbol id="i-home" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></symbol>',
    '<symbol id="i-book" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></symbol>',
    '<symbol id="i-cap" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m2 9 10-5 10 5-10 5L2 9z"/><path d="M6 11.5V17c0 1.5 3 3 6 3s6-1.5 6-3v-5.5"/></symbol>',
    '<symbol id="i-calendar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></symbol>',
    '<symbol id="i-bookmark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4V3z"/></symbol>',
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
    "</svg>"
  ].join("");

  document.body.insertAdjacentHTML("afterbegin", SPRITE);

  var app = document.querySelector(".app");
  if (!app) return;

  var lastMain = "home";
  var toastTimer = null;

  function fa(n) {
    return String(n).replace(/\d/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[d]; });
  }

  function toast(message) {
    var el = app.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      app.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove("is-visible");
    }, 2200);
  }

  function show(name) {
    var screen = app.querySelector('.screen[data-screen="' + name + '"]');
    if (!screen) {
      toast("این بخش در این نمونهٔ اکتشافی طراحی نشده");
      return;
    }
    app.querySelectorAll(".screen").forEach(function (s) {
      s.hidden = s.dataset.screen !== name;
    });
    app.dataset.screen = name;
    app.querySelectorAll(".tab").forEach(function (t) {
      if (t.dataset.nav === name) t.setAttribute("aria-current", "page");
      else t.removeAttribute("aria-current");
    });
    if (name !== "reader") lastMain = name;
    var heading = screen.querySelector("[data-screen-title]");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
    var content = screen.querySelector(".content");
    if (content) content.scrollTop = 0;
  }

  document.addEventListener("click", function (event) {
    var target = event.target;

    var nav = target.closest("[data-nav]");
    if (nav && app.contains(nav)) {
      event.preventDefault();
      show(nav.dataset.nav);
      return;
    }

    var opener = target.closest("[data-open-reader]");
    if (opener && app.contains(opener)) {
      event.preventDefault();
      var map = {
        "reader-title": opener.dataset.title,
        "reader-version": opener.dataset.version,
        "reader-byline": opener.dataset.byline,
        "reader-subject": opener.dataset.subject
      };
      Object.keys(map).forEach(function (id) {
        var el = document.getElementById(id);
        if (el && map[id]) el.textContent = map[id];
      });
      var bar = document.getElementById("reader-progress");
      if (bar && opener.dataset.progress) bar.style.setProperty("--p", opener.dataset.progress + "%");
      show("reader");
      return;
    }

    var back = target.closest("[data-reader-back]");
    if (back) {
      show(lastMain);
      return;
    }

    var save = target.closest("[data-save]");
    if (save) {
      event.preventDefault();
      var saved = save.getAttribute("aria-pressed") === "true";
      save.setAttribute("aria-pressed", String(!saved));
      save.setAttribute("aria-label", saved ? "افزودن به کتابخانه" : "حذف از کتابخانه");
      save.classList.toggle("is-saved", !saved);
      toast(saved ? "از کتابخانه حذف شد" : "به کتابخانه اضافه شد");
      return;
    }

    var toc = target.closest("[data-toc]");
    if (toc) {
      var panel = document.getElementById("toc-panel");
      if (panel) {
        var open = panel.hidden;
        panel.hidden = !open;
        app.querySelectorAll("[data-toc]").forEach(function (b) {
          b.setAttribute("aria-expanded", String(open));
        });
      }
      return;
    }

    var size = target.closest("[data-textsize]");
    if (size) {
      var steps = [15, 17, 19];
      var current = parseInt(app.style.getPropertyValue("--reader-size") || "15", 10);
      var next = steps[(steps.indexOf(current) + 1) % steps.length];
      app.style.setProperty("--reader-size", next + "px");
      var label = document.getElementById("size-label");
      if (label) label.textContent = fa(next);
      return;
    }

    var segment = target.closest("[data-filter]");
    if (segment) {
      app.querySelectorAll("[data-filter]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b === segment));
      });
      var kind = segment.dataset.filter;
      var rows = app.querySelectorAll("[data-kind]");
      var visible = 0;
      rows.forEach(function (row) {
        var on = kind === "all" || row.dataset.kind === kind;
        row.hidden = !on;
        if (on) visible += 1;
      });
      var empty = app.querySelector(".lib-empty");
      if (empty) empty.hidden = visible !== 0;
      return;
    }

    var chip = target.closest("[data-chip]");
    if (chip) {
      var pressed = chip.getAttribute("aria-pressed") === "true";
      chip.setAttribute("aria-pressed", String(!pressed));
      var count = app.querySelectorAll("[data-chip][aria-pressed='true']").length;
      var counter = document.getElementById("filter-count");
      if (counter) counter.textContent = count ? fa(count) + " فیلتر" : "همه";
      return;
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    var panel = document.getElementById("toc-panel");
    if (panel && !panel.hidden) {
      panel.hidden = true;
      return;
    }
    if (app.dataset.screen === "reader") show(lastMain);
  });

  show("home");
})();
