# DD-0001: Minimal Dark Mobile Design System

| Field | Value |
|---|---|
| **ID** | DD-0001 |
| **Title** | Minimal Dark Mobile Design System |
| **Persian title** | سامانهٔ طراحی موبایل مینیمال تیره |
| **Status** | ✅ APPROVED |
| **Scope** | Android Native app + iOS Web App (PWA) |
| **Date** | 2026-12-14 |
| **Product** | مُنت‌آموز / MontAmooz |
| **Task record** | `P35` (documentation only) |
| **Related** | [PD-0001](../product/pd-0001-personal-library-live-notes.md) · [BRAND.md](../BRAND.md) · [PRODUCT_SPEC.md](../PRODUCT_SPEC.md) · [ARCHITECTURE.md](../ARCHITECTURE.md) · [USER-GUIDE-STUDENTS.md](../USER-GUIDE-STUDENTS.md) · `EPIC-PL` |

**Decision statement.** The mobile experience of مُنت‌آموز uses one minimal, Dark First visual language across the Android Native app and the iOS Web App: near-black background, very dark grey surfaces, subtle low-contrast hairlines, off-white primary text, grey secondary text, one restrained warm accent, soft shapes with pill actions, Persian-first typography, and RTL-first layout. The main shell is a top bar (menu on the right; search and notifications on the left), a four-tab bottom navigation (خانه، کتابخانه، دوره‌ها، کلاس‌ها) and a content-first reader. This DD is the authoritative design reference for the mobile experience until a newer DD supersedes it. It records direction only; it implements no UI.

---

## 0. Place in the documentation system

- **DD = Design Decision.** It records an approved visual/UX language: tokens, navigation, screen direction and acceptance criteria. It does not replace a **PD** (product intent, [`docs/product/`](../product/)) or an **ADR** (technical decision, [`docs/adr/`](../adr/)).
- Mobile technology (WebView/TWA vs React Native vs Kotlin), authentication contract and distribution remain technical/product questions owned by `PL-03` (ADR) and PD-0001 Q8. This DD decides only the visual language.
- **Numbering:** `docs/design/dd-NNNN-kebab-title.md`; numbers are sequential and never reused. Status lifecycle: `PROPOSED → APPROVED / REJECTED / SUPERSEDED by NNNN`.
- **Conflict priority:** product intent from PD-0001, technical decisions from ADRs, execution state from `PROJECT_STATUS.md`, visual language for mobile from this DD (until superseded).
- This document is the single home of the approved mobile direction; other documents link to it (anti-duplication rule, [`PROJECT_DOCUMENTATION_GUIDE.md §3`](../../PROJECT_DOCUMENTATION_GUIDE.md)).

---

## 1. Product context

- The mobile experience targets students reading on phones. PD-0001 approved a **personal library** of pamphlets, **live reading** of the latest approved version, and a **complete mobile experience** (Android native + iOS web app), explicitly "not a shrunken website" ([PD-0001 §2](../product/pd-0001-personal-library-live-notes.md)).
- The existing web app is a responsive RTL SPA with a brutalist brand: warm palette, sharp corners, dense desktop layouts (`docs/BRAND.md`, `src/app/globals.css`). The mobile direction is deliberately calmer: dark, quiet, spacious, reading-first.
- The product owner approved the mobile visual direction on **2026-12-14**, with an inline reference image and a written direction. The reference image is the **official visual reference** for the mobile language (owner directive, 2026-12-14); the written direction is the authoritative summary of the approved decisions. The binary asset was delivered on **2026-12-14** and is embedded in §10; no visual detail is decided from a guess.
- Primary audience of this design: **students** reading and managing pamphlets. Teachers use the same shell for their own flows, but this DD does not design teacher-specific mobile screens.
- Hard product constraints carried over: Persian/RTL from the outset, Persian digits and dates, no broken Persian names, adequate touch targets, platform conventions respected, one visual language across Android and iOS.

---

## 2. Design System

> **Seed tokens.** Values in this section are the approved starting point. They must be reconciled with `docs/BRAND.md` and validated on a real device during UI implementation (`PL-04`). No token here is final code.
>
> **Provenance:** the seed values come from the product owner's written direction (2026-12-14) and are the approved starting point. Exact hex values remain **SEED** until a BRAND amendment records the final palette.

### 2.1 Color tokens

Dark First: dark is the primary and only decided mobile theme. A light mobile theme is **not decided**.

| Token | Seed value | Role | Usage |
|---|---|---|---|
| `background` | `#0B0B0B` | App canvas | Behind everything; near-black, not pure black |
| `surface` | `#151515` | Surface | List rows, cards, top/bottom bars |
| `surface-elevated` | `#252525` | Elevated surface | Drawer, sheets, dialogs, active-tab pill |
| `border-subtle` | `#303030` | Subtle border | 1px hairlines, dividers, control outlines |
| `text-primary` | `#F1F1EE` | Primary text | Headings, body, button labels |
| `text-secondary` | `#A6A6A0` | Secondary text | Metadata, captions, inactive icons |
| `accent` | `#D98260` | Muted accent | Brand mark, active state, progress, small emphasis |

Derived, without adding hues:

| Alias | Derivation | Usage |
|---|---|---|
| `accent-foreground` | `#0B0B0B` (background) | Text/icon on an accent fill |
| `scrim` | `background` at opacity | Modal/drawer overlay |
| `success` / `warning` / `danger` | existing BRAND tokens (`#16A34A` / `#D97706` / `#DC2626`) | Status only; dark-mode contrast must be validated |

**Color rules**

- Accent is for **brand, active, progress and small emphasis only** — never large backgrounds, never decoration.
- No busy gradients, no glows, no colored shadows. Elevation comes from surface lightness (§2.8).
- Every color is a token. No raw hex values in components (BRAND §7/§8).
- Borders are decorative separation, not the only carrier of meaning; focus indicators use the accent, not `border-subtle`.
- The secondary brand gold (`#DAA144`) is **not** part of the mobile seed. Using it is OPEN.
- **BRAND reconciliation (pending):** the accent seed `#D98260` is a muted member of the existing terracotta family around brand primary `#DD614C`; the final value must be reconciled with BRAND. The dark neutral ramp is a dark-mode extension of the existing surface role (BRAND defines `#FFFFFF` surfaces for web). The existing generic `.dark` block in `src/app/globals.css` is **not** this approved palette; UI implementation must introduce these tokens rather than assume that block is the design.
- Approximate contrast on `background` (computed from the seed hex values; re-verify with a contrast tool): primary ≈17:1, secondary ≈8:1, accent ≈6.8:1; `border-subtle` ≈1.5:1 (intentionally subtle, decorative only).
- **Non-text contrast:** `surface-elevated` (`#252525`) on `background` is ≈1.28:1 and `border-subtle` (`#303030`) ≈1.49:1 — both below the 3:1 requirement for UI components and states. Active states and secondary buttons therefore need a stronger indicator (accent icon/label or higher-contrast outline), or borders must be scoped as decorative only. The resolution is **OPEN** and is validated in UI implementation (§2.11).

### 2.2 Typography

Persian readability first.

| Property | Decision |
|---|---|
| UI family | **Vazirmatn** (already the project UI font, loaded in `src/app/layout.tsx`; OFL licensed) — judged suitable; final confirmation in UI |
| Mono | **JetBrains Mono** for code, version numbers and technical labels |
| Display | Darker Grotesque is not used for Persian body text; whether it is used at all on mobile is OPEN |
| Weights | 400 regular, 500 medium, 600 semibold maximum for UI; no excessive bold |
| Digits / dates | Persian digits via existing `faNumber` / Jalali `faDate` (`src/lib/format.ts`) |
| Formulas | Existing KaTeX/Markdown rendering; formulas stay LTR-safe inside RTL text |

**Seed type scale** (validate on device; the reader's text size is user-adjustable):

| Role | Size | Weight | Line height | Usage |
|---|---|---|---|---|
| Display | 28 | 600 | 1.4 | Home greeting |
| Headline | 22 | 600 | 1.5 | Screen title |
| Title | 17 | 600 | 1.6 | Row title, reader title |
| Body | 15 | 400 | 1.9 | Long-form reading (never below 1.8) |
| Body-sm | 14 | 400 | 1.8 | Secondary content |
| Label | 13 | 500 | 1.5 | Tab labels, buttons |
| Caption | 12 | 400 | 1.6 | Metadata, version labels (mono) |

- Clear hierarchy, comfortable line-height, no all-caps styling for Persian.
- The layout must survive 200% text scaling without clipping (§2.11).

### 2.3 Spacing scale

4px base, extending BRAND's 4/8/12/16/24/32 with 48 for screen breathing.

| Token | Value | Usage |
|---|---|---|
| `space-1` | 4 | Icon/text gap, hairline offsets |
| `space-2` | 8 | Inline gaps, chip padding, between touch targets |
| `space-3` | 12 | List-row inner padding |
| `space-4` | 16 | Screen gutter, button padding |
| `space-6` | 24 | Section gap |
| `space-8` | 32 | Screen breathing, hero blocks |
| `space-12` | 48 | Large empty-state breathing |

Whitespace separates concerns before borders or shadows. One thing per screen.

### 2.4 Border radius

Mobile deliberately diverges from the web's radius-0 brutalist rule. Web stays sharp until BRAND is reconciled.

| Token | Value | Usage |
|---|---|---|
| `radius-sm` | 8 | Inputs, chips, small controls |
| `radius-md` | 12 | List rows, cards |
| `radius-lg` | 16 | Sheets, drawer |
| `radius-xl` | 20 | Large bottom sheets |
| `radius-pill` | 999 | Buttons, tabs, active-tab pill |

Thin borders, no heavy shadows.

### 2.5 Button styles

| Style | Shape | Fill | Label | Border | Min height | Usage |
|---|---|---|---|---|---|---|
| Primary | Pill | `accent` | `accent-foreground` | none | 48 | One per screen — e.g. «ادامه مطالعه» |
| Secondary | Pill | `surface-elevated` | `text-primary` | 1px `border-subtle` | 48 | Alternative action |
| Ghost / icon | Pill or square | transparent | `text-secondary` (active: `accent`) | none | 44×44 (iOS) / 48×48dp (Android) | Top bar, reader controls |
| Text link | none | none | `accent` | none | 44 | Inline navigation |

- Every interactive element must define hover/focus-visible/pressed/disabled/loading states (BRAND §10) and an accessible Persian label.
- The exact visuals of those states are **OPEN** in this DD (explicitly not decided here).
- At most one primary button per screen.

### 2.6 Iconography

- Simple **line** icons only; no emoji as icons, no filled illustrations in navigation.
- Sizes: 24 default, 20 inline; stroke 1.5–2; rounded joins are a seed.
- The project already depends on `lucide-react`; use it if it fits. No new icon dependency for this DD. Final icon set is a seed.

| Context | Icon | Mirror in RTL? |
|---|---|---|
| Bottom nav — خانه | House | no |
| Bottom nav — کتابخانه | BookOpen (library) | no |
| Bottom nav — دوره‌ها | GraduationCap | no |
| Bottom nav — کلاس‌ها | CalendarDays | no |
| Top bar — menu | Menu | no |
| Top bar — search | Search | no |
| Top bar — notifications | Bell | no |
| Reader — back | Chevron/arrow | **yes** (points toward the start/right edge) |
| Reader — TOC | List | no |
| Reader — bookmark (future, reading-tools PD) | Bookmark | no |
| Reader — text size | Aa / Type | no |
| Reading progress | thin track/indicator | n/a |

### 2.7 Layout & composition

- Content first: one primary thing per screen, generous whitespace.
- No dashboard grids, no dense card collections, no marketing banners inside the reading flow.
- Hierarchy: headline → support text → primary action.
- Fixed chrome is minimal: top bar + bottom nav on main screens; the reader replaces them.
- Max content width on large phones/tablets is OPEN; do not stretch the reading column edge-to-edge.
- No decorative gradients or glows.

### 2.8 Surface hierarchy

| Level | Token | Value | Examples |
|---|---|---|---|
| 0 | `background` | `#0B0B0B` | App canvas |
| 1 | `surface` | `#151515` | List rows, cards, top/bottom bars |
| 2 | `surface-elevated` | `#252525` | Drawer, sheets, dialogs, active-tab pill |

- Separation between levels: 1px `border-subtle` and lightness difference only.
- **No drop shadows.** Modal separation uses `scrim`, not shadow.
- Which bar sits at level 0 vs 1 is a seed, validated in UI.

### 2.9 RTL rules

RTL is the default from the outset, not a later adaptation.

- Document: `dir="rtl"` and `lang="fa"` (already set in `src/app/layout.tsx`).
- Use CSS **logical properties** (`padding-inline-start`, `margin-inline-end`, `inset-inline`) instead of physical left/right (BRAND §9).
- **Top bar:** start edge (right) = menu; end edge (left) = search + notifications.
- **Drawer:** opens from the start edge (right).
- **Bottom nav:** tabs ordered start → end: خانه (rightmost) → کتابخانه → دوره‌ها → کلاس‌ها (leftmost).
- **Direction-aware icons are mirrored** (back/forward chevrons, arrows). Semantic icons (house, book, cap, calendar, search, bell, menu) are not mirrored.
- Persian text: correct ZWNJ, Persian digits and Jalali dates. Mixed Persian/Latin strings (titles, version labels) are bidi-isolated; never let a version number or English term reorder a Persian name.
- No truncated Persian name may break its meaning; use end ellipsis with bidi isolation.
- Forms: Persian keyboard support, visible labels, Persian error messages, input direction handled per field.
- The same rules apply to the Android Native app and the iOS Web App.

### 2.10 Mobile safe areas

- iOS Web App: `viewport-fit=cover` and `env(safe-area-inset-*)` (implementation later).
- Android: edge-to-edge window insets; never draw under the status bar or gesture bar.
- Top bar: top safe inset + 8.
- Bottom nav: its height + bottom safe inset; separate from the gesture handle.
- Scroll content: bottom padding = bottom nav height + safe inset (plus reader controls when shown).
- Reader controls and sheets respect all insets.
- Touch targets: ≥44×44pt (iOS) / ≥48×48dp (Android), ≥8 gap.
- Portrait is the reference orientation; landscape behavior is OPEN.

### 2.11 Accessibility requirements

Target: WCAG 2.2 AA for the web app, and the Android accessibility equivalent.

- **Contrast:** body text ≥4.5:1, large text ≥3:1, icons/focus/non-text UI ≥3:1. Seed palette must be verified (§2.1). The surface/border ramp is intentionally low-contrast and cannot be the only active-state indicator (see the non-text contrast note in §2.1); exact resolution OPEN.
- **Text scaling:** OS font scaling and browser zoom up to 200% without loss of content or function; the reader also has an explicit text-size control.
- **Focus:** visible focus indicator with ≥3:1 contrast; logical focus order; drawer is a modal with focus trap, Escape/back dismiss, and focus return.
- **Screen readers:** Persian accessible names, correct roles, `aria-current="page"` on the active tab, buttons labeled by action, decorative icons hidden.
- **No color-only meaning:** active tab has pill + label + `aria-current`; errors have text, not only red.
- **Motion:** respect reduced-motion; no essential animation.
- **Standard accessible paths only:** no floating accessibility widget (explicitly excluded from the reference, §7). Accessibility lives in semantic HTML, native accessibility APIs, focus order, contrast and scaling.
- **Forms:** labeled fields, Persian errors, autocomplete hints, no placeholder-as-label.
- **Touch:** targets per §2.10; no hover-only actions.

---

## 3. Navigation

The shell has three navigation responsibilities: top bar (contextual actions), drawer (general/account items), bottom navigation (main destinations). The reader replaces the shell chrome.

### 3.1 Top bar

Layout, RTL:

| Edge | Control | Responsibility |
|---|---|---|
| Start (right) | Menu button | Opens the navigation drawer |
| End (left) | Search button | Search pamphlets the user can access, and courses |
| End (left) | Notifications button | New pamphlet versions, online classes, purchased-course announcements, important messages; subtle unread indicator |

- **No other top-bar buttons.** The unread indicator is subtle (a dot is the seed); whether a numeric count is added is OPEN.
- Both end buttons share the same row; the menu is alone on the start side.
- Accessible Persian labels and 44/48 touch targets are mandatory.
- The search results screen layout is **OPEN** (not designed here).
- Whether the bar is sticky and what inner screens show as title/back is **OPEN**; the reader owns its own back control (§6).

### 3.2 Navigation drawer

- Opens from the start edge (right), over a scrim, as a modal.
- **Approved responsibilities:** account, settings, help/support, and future general items.
- Main destinations stay in the bottom nav; the drawer carries general and account items.
- Dismiss by scrim tap, back gesture/button, or Escape (web).
- Focus is trapped while open and returned on close.
- The final item list and order beyond the approved items are **OPEN**.

### 3.3 Bottom navigation

Four tabs, RTL order (the first item is the rightmost):

| Order | Label | Icon | Destination family | Current SPA route (seed mapping) |
|---|---|---|---|---|
| 1 | خانه | House | Home | `#/` |
| 2 | کتابخانه | BookOpen (library) | Personal library | `#/library` — **planned** (`PL-06`, not implemented yet) |
| 3 | دوره‌ها | GraduationCap | Courses | `#/courses` |
| 4 | کلاس‌ها | CalendarDays | Classes / sessions | `#/sessions` |

- Exactly four tabs; no "more" tab, no crowded bar.
- Line icons + short Persian labels, always visible.
- Clear active state via a pill/surface background (exact visuals are a seed). Active tab also exposed to assistive tech.
- Fixed on main screens; safe-area and gesture-navigation aware.
- **Hidden or replaced by reader controls on the reading screen.**
- Inner library/courses/classes screens are **not designed** in this DD.

### 3.4 Shell composition

| Zone | Content |
|---|---|
| Top bar | Start (right): menu · End (left): search, notifications (§3.1) |
| Content | One screen's primary content, generous whitespace |
| Bottom nav | Four tabs in RTL order (§3.3); hidden in the reader |

On the reading screen the bottom navigation is removed and the reader's own controls appear on demand.

---

## 4. Home

Approved composition, in order:

1. **Brand mark** (placement within the home layout is a seed; exact spot OPEN).
2. **Personalized greeting:** «سلام، [نام دانش‌آموز]!»
3. **One short supporting line** (copy OPEN).
4. **ONE primary CTA:** «ادامه مطالعه» with smart behavior:

| Condition | CTA behavior |
|---|---|
| A last readable pamphlet exists | Continue that pamphlet, showing its progress if any |
| No last pamphlet, library not empty | Open the personal library |
| Library empty | A suitable start message (exact copy OPEN) |

- Avoid multiple cards. Only limited contextual items appear **when they exist**: last read pamphlet, next online class.
- No dashboard grid, no promotional carousels.
- Guest/no-name behavior for the greeting is **OPEN**.
- Everything below the CTA (contextual item layout, progress representation) is OPEN.

---

## 5. Library

Approved scope:

- The student's personal pamphlet list (PD-0001 personal library).
- Search, sorting, folders and tags: **deferred to post-MVP** (PD-0001 §4.1/§8.4). The global top-bar search remains approved (pamphlets the user can access, courses).
- Access to the latest published version (PD-0001 terminology: the latest **approved** version; see V1–V8).
- Minimal metadata per entry.
- Continue-reading entry point.
- It is **not a busy store**: no product marketing, no dense grids.

Carried from PD-0001 §4.1 (minimum row information): title, grade/subject, the latest approved version at the time the list is shown, and (suggested) last-opened time. Empty/error/offline behavior follows PD-0001 §4.2/§4.3 rules.

**OPEN:** row layout, exact metadata line, empty state design. Library search/sort/folders/tags are deferred (PD-0001 §8.4), not an open design question for MVP. The inner library screen is not designed here.

---

## 6. Reader

The reader maximizes content space.

**Approved controls (minimal):** back, title, table of contents (only if the document is structured), text size/zoom, reading progress. **Bookmark** (in-text) is not an approved MVP tool; it belongs to the separate reading-tools product decision (PD-0001 §4.6, **OPEN**).

- Controls appear **on demand** (e.g. tap to reveal, tap to hide). Exact gesture, auto-hide behavior and placement are **OPEN**.
- Bottom navigation is hidden; the reader's controls replace the shell.
- **New version notice (PROPOSED, not approved):** PD-0001 §4.2 proposes a small, non-intrusive notice when a newer approved version exists. Exact copy/action and visual treatment are **OPEN** and must respect PD-0001 (never swap content under the reader).
- **Online vs downloaded** labeling follows PD-0001 V5 and §4.3; the exact visual treatment is OPEN.
- Reading content: Persian RTL Markdown with KaTeX formulas, long scroll, comfortable line-height and measure.
- TOC presentation is **OPEN**; bookmark and other in-text tools are outside this DD (separate reading-tools PD).
- **Advanced annotation, highlight and notes are NOT decided here.** They are a separate product decision (PD-0001 §4.6).

---

## 7. What NOT to copy from the reference

The reference image is the **official visual reference** for the mobile language (owner directive, 2026-12-14), but these elements are explicitly excluded from مُنت‌آموز:

| Reference element | Decision |
|---|---|
| Claude logo / identity | **Never** |
| "Ask Claude" | **Never** |
| Chat input bar | **Never** |
| Mic / voice mode | **Never** |
| Plan-upgrade button | **Never** |
| Ghost icon / features | **Never** |
| Vertical accessibility widget | **Never** — accessibility lives in standard accessible paths (§2.11) |

Also excluded by the approved direction: busy gradients, glows, heavy shadows, dashboard grids, and extra top-bar buttons.

---

## 8. Relationship to other decisions and plans

| Area | Relationship |
|---|---|
| **PD-0001** | Defines the product intent: personal library, live notes, complete mobile experience. This DD defines the approved visual language for that experience and does not change any PD decision, invariant (V1–V8) or acceptance criterion (AC-1–AC-13). PD-0001 §10 remains pending for everything this DD does not cover. |
| **Mobile roadmap** | `PL-03` (ADR: PWA + Android strategy, auth contract, distribution) is still OPEN. `PL-04` (receive visual references and design the reading UX) consumes this DD. `PL-14` (iOS PWA) and `PL-15` (Android app) implement it later. |
| **Course integration** | The «دوره‌ها» tab is the mobile entry to courses; purchased-course content and course-related pamphlets follow PD-0001 §4.5 / `PL-11`. Inner course screens are not designed here. |
| **Class integration** | The «کلاس‌ها» tab is the mobile entry to class sessions; materials/access follow PD-0001 §4.5 / `PL-12`. Inner class screens are not designed here. |
| **Reading experience** | Home → Library → Reader is the approved reading path; live-version behavior is owned by `PL-07` and PD-0001. |
| **BRAND.md** | Still authoritative for the web brand. The mobile seed palette and soft shapes must be reconciled there during UI implementation; BRAND has a one-line cross-link to this DD. |
| **ARCHITECTURE.md §10** | Still lists "no mobile app" as a current non-goal; the mobile-strategy ADR (`PL-03`) must reconcile it through an authorized document update, not this DD. |
| **Existing SPA** | `#/`, `#/courses`, `#/sessions` exist today; `#/library` is planned (`PL-06`). This DD adds no route. |

---

## 9. Approved vs open decisions

Status legend: **APPROVED** = decided by the product owner · **SEED** = approved starting point that must be validated/reconciled · **OPEN** = no decision yet.

| # | Subject | Status | Note |
|---|---|---|---|
| 1 | Dark First mobile theme | APPROVED | Light theme not decided |
| 2 | Seed palette (7 values, §2.1) | APPROVED as starting point | Final hex reconciliation with BRAND is OPEN |
| 3 | Restrained accent usage | APPROVED | Brand/active/progress/small emphasis only |
| 4 | Soft shapes, pill buttons, thin borders, no heavy shadows | APPROVED | Radius values are SEED |
| 5 | Line icons | APPROVED | Final icon set is SEED |
| 6 | Persian-first typography, existing font if suitable | APPROVED | Vazirmatn judged suitable (SEED); final confirmation OPEN |
| 7 | Top bar: menu right; search + notifications left; nothing else | APPROVED | Bar position/title behavior OPEN |
| 8 | Drawer items: account, settings, help/support, future general items | APPROVED | Final list/order OPEN |
| 9 | Bottom nav: 4 tabs, RTL order, labels, icons, active pill, safe area, hidden in reader | APPROVED | Active-state visuals SEED |
| 10 | Home composition + one smart CTA | APPROVED | Copy and contextual layout OPEN |
| 11 | Library scope (list, latest version, minimal metadata, continue) | APPROVED | Library search/sort/folders/tags deferred (PD-0001 §8.4); row layout OPEN |
| 12 | Reader minimal controls (back, title, TOC if structured, text size/zoom, progress) on demand | APPROVED | Placement and TOC/text-size details OPEN; new-version notice is **PROPOSED** (PD-0001 §4.2) with visual treatment OPEN; bookmark is not an MVP tool |
| 13 | RTL-first rules (§2.9) | APPROVED | — |
| 14 | One visual language across Android Native and iOS Web App | APPROVED | Platform conventions respected |
| 15 | Exclusion of Claude-specific elements (§7) | APPROVED | — |
| 16 | Type scale values (§2.2) | SEED | Validate on device |
| 17 | Spacing scale (§2.3) | SEED | Extends BRAND scale with 48 |
| 18 | Radius values (§2.4) | SEED | Web stays 0 until BRAND reconciliation |
| 19 | Active-tab exact visual | SEED | Pill is approved; exact treatment open (non-text contrast, §2.1) |
| 20 | Notifications indicator: dot vs count | OPEN | "Subtle unread indicator" is approved |
| 21 | Search screen layout | OPEN | — |
| 22 | Light mobile theme | OPEN | Not part of this direction |
| 23 | Inner library/courses/classes screens | OPEN | Not designed here |
| 24 | Reader TOC, text-size steps, control placement | OPEN | Bookmark and other in-text tools: separate reading-tools PD (PD-0001 §4.6) |
| 25 | Interactive states and animations | OPEN | Explicitly not decided in this task |
| 26 | Advanced reading tools (annotation, highlight, notes) | OPEN | Separate product decision |
| 27 | Portrait/landscape behavior | OPEN | Portrait is the reference |
| 28 | Guest greeting fallback | OPEN | — |
| 29 | Empty-state copy (home/library) | OPEN | — |
| 30 | Mobile technology, auth contract, distribution | OPEN | ADR (`PL-03`); PD Q8 |
| 31 | Visual reference image file | DELIVERED | Official visual reference (owner, 2026-12-14); delivered 2026-12-14 (§10) |

---

## 10. Pending visual references

> **Status: DELIVERED 2026-12-14.**

![مرجع بصری موبایل](../assets/mobile/montamooz-mobile-visual-reference-001.jpg)

*مرجع بصری موبایل مالک محصول (۲۰۲۶-۱۲-۱۴) — فقط مرجع زبان بصری؛ عناصر مخصوص Claude طبق §7 مستثنا هستند و کپی نمی‌شوند.*

- The product owner showed the mobile visual reference inline on **2026-12-14**; the binary image was delivered on **2026-12-14**.
- Delivered location: `docs/assets/mobile/montamooz-mobile-visual-reference-001.jpg` (provenance and embed: [assets/mobile/README.md](../assets/mobile/README.md)).
- **No visual detail is decided from a guess.** This DD records the written direction and the approved statements above; the image is a reference, not a new decision source.
- The reference image is the **official visual reference** for the mobile language (owner directive, 2026-12-14). The written direction remains the authoritative record of the approved decisions.

---

## 11. Acceptance criteria for future UI implementation

| ID | Criterion |
|---|---|
| **AC-DD-1** | Only DD/BRAND tokens are used; no raw hex in components; accent appears only for brand/active/progress/small emphasis; no gradients, glows or heavy shadows. |
| **AC-DD-2** | RTL from the outset: `dir="rtl"`, logical CSS properties, menu on the right, search/notifications on the left, drawer from the right, bottom tabs right-to-left, direction-aware icons mirrored. |
| **AC-DD-3** | Top bar contains exactly three controls (menu, search, notifications), each with a Persian accessible label and adequate touch target. |
| **AC-DD-4** | Bottom nav has exactly four tabs with the approved labels/icons/order, a clear active state, safe-area padding, and is hidden in the reader. |
| **AC-DD-5** | Home has the brand mark, the personalized greeting, one short line and exactly one primary CTA; the CTA follows the smart-behavior table; no card grid; contextual items appear only when data exists. |
| **AC-DD-6** | Library lists the personal pamphlets with latest-version access, minimal metadata and continue-reading; no storefront clutter; library search/sort/folders/tags stay deferred (PD-0001 §8.4). |
| **AC-DD-7** | Reader is content-first with the approved minimal controls on demand and reading progress; if the PROPOSED new-version notice is approved, it is small and non-intrusive; no chat bar, mic, upgrade button, ghost feature or floating accessibility widget; no undecided annotation/highlight/notes or bookmark tools. |
| **AC-DD-8** | Typography uses Vazirmatn, Persian digits/dates, a clear hierarchy, comfortable Persian line-height, and survives 200% text scaling. |
| **AC-DD-9** | Accessibility: contrast targets met, touch targets met, visible focus, screen-reader labels, modal focus trap, reduced motion respected, no color-only meaning. |
| **AC-DD-10** | Safe areas respected on iOS Web App and Android (status bar, gesture navigation, reader controls). |
| **AC-DD-11** | The same visual language ships on Android Native and iOS Web App while respecting platform conventions; no UI code starts before `PL-03`/`PL-04` decisions. |
| **AC-DD-12** | No visual detail is invented while the reference asset is missing; the delivered reference is recorded before visual sign-off. |

---

## 12. No UI implementation in this task

`P35` is documentation only:

- No changes to `src/`, `tests/`, `prisma/` or `package.json`.
- No new dependency, no route, no component, no CSS token added to the codebase.
- Future implementation tasks (`PL-04`, `PL-06`, `PL-07`, `PL-14`, `PL-15`) must reference this DD and the delivered visual reference.

---

## 13. Change history

| Date | Change | Status |
|---|---|---|
| 2026-12-14 | Initial record of the product owner's approved mobile visual language (`P35`) | APPROVED |
| 2026-12-18 | §14: the 2026-12-15 approved hybrid exploration registered as a reference set and mapped to the implemented library/reader surfaces (`P71`، PL-04) | APPROVED (reference) / PARTIAL (implementation) |
| 2026-12-25 | §14: mapping refreshed against `main` — the dark shell and the four-tab bottom nav are implemented (PR `#88`); the §2.2 weight ceiling on mobile is not; the pages that still hardcode light colours are listed for the `P94` series | APPROVED (reference) / PARTIAL (implementation) |
| 2026-12-25 | §14: the remaining light-palette pages are resolved — phase A of the UX plan (`P94.1`–`P94.7`) converts every service page to the §2.1 tokens, adds an automated text-contrast guard at 390/1440px and scans every component for light-palette utilities; D-002/D-013/D-018 marked 🟢 | APPROVED (reference) / IMPLEMENTED (shell), PENDING (§2.2 weights, §4-5 desktop brand pairs) |

---

## 14. مراجع تأییدشدهٔ تکمیلی و نگاشت پیاده‌سازی (PL-04، 2026-12-18)

> این بخش `PL-04` را انجام می‌دهد: مرجع بصری دریافت‌شده ثبت می‌شود و به تصمیم اجرایی نگاشت می‌شود. **هیچ جزئیات بصری حدس زده نمی‌شود**؛ هر چیزی که این تصمیم‌ها پوشش نمی‌دهند با سبک موجود اپ می‌ماند.

**مجموعهٔ مرجع:**
- بررسی طراحی «نسخهٔ نهایی ترکیبی» (`final-hybrid`) که مالک محصول در **2026-12-15** تأیید کرد؛ در فضای کاری مالک است و در این ریپو کامیت نشده، اما تصمیم‌هایش (D-001…D-027) در این سند ثبت می‌شوند تا ریپو خودکفا بماند.
- تصویر مرجع موبایل مالک (§10، `docs/assets/mobile/montamooz-mobile-visual-reference-001.jpg`).
- پاسخ‌های محصولی PD-0001 §11 (Q1–Q13) و ADR-0018/0019.

**نگاشت تصمیم‌های تأییدشده به کد امروز:**

| تصمیم (hybrid) | موضوع | در کد امروز |
|---|---|---|
| D-005 | کتابخانه فهرست ردیفی، نه گرید | ✅ `#/library`، `#/saved`، `#/updates` ردیف‌های فشرده‌اند (PL-06) |
| D-007/D-008/D-017 | برچسب نسخه (جاری/تاریخی/دیده‌نشده)، طلایی فقط برای نسخه | 🟡 نشان طلایی نسخه و برچسب «تأییدشده/پیش‌نویس» هست؛ تاکسونومی کامل نسخه در PL-07/PL-08 جزئی پیاده شد |
| D-009 | خوانندهٔ مینیمال + حفظ موقعیت | 🟡 موقعیت مطالعه ذخیره و بازیابی می‌شود (PL-10)؛ چیدمان مینیمال خواننده هنوز نیست |
| D-010/D-026 | تاریخچهٔ مستقل + مقایسه | ✅ `#/pamphlet/{id}/history` با مقایسه (PL-08)؛ نوار کناری دسکتاپ نه |
| D-011/D-025 | تغییرات فقط برای کتابخانه/بوکمارک خود کاربر | ✅ صفحهٔ «تغییرات» (PL-13) |
| D-021 | دامنهٔ MVP کتابخانه | ✅ ذخیره/حذف/فهرست/بازکردن/موقعیت (PL-05/06/10) |
| D-023 | anchor پایدار موقعیت | ✅ (PL-10) |
| D-022 | کتابخانهٔ موقت مهمان + انتقال پس از ورود | ❌ پیاده نشده (فقط localStorage موقعیت/کش؛ انتقال مهمان نه) |
| D-024 | چهار اندازهٔ متن خواننده | ❌ پیاده نشده |
| D-002/D-013/D-018 | تیره‌اول، موبایل‌اول با نوار پایین چهارتبی | 🟢 پیاده‌شده: توکن‌های تیرهٔ §2.1 زیر `lg` در `src/app/globals.css` + نوار پایین چهارتبی (`mobile-bottom-nav.tsx`) در PR `#88`؛ فاز `A` برنامهٔ UX (۲۰۲۶-۱۲-۲۵، سری `P94.1`–`P94.7`) همهٔ صفحه‌های باقی‌مانده را به همان توکن‌ها رساند و گارد خودکار کنتراست (`tests/e2e/contrast.spec.ts` + اسکن واحد همهٔ کامپوننت‌ها) برقراری‌اش را نگه می‌دارد. جفت‌های برند دسکتاپ و اعداد تزئینی گام‌ها استثنای ثبت‌شدهٔ گارد‌اند (§4-۴ و §4-5 برنامه) |
| §2.2 | وزن UI در موبایل (۴۰۰/۵۰۰/۶۰۰، بدون bold اضافی) | ❌ پوستهٔ تیره وزن‌های وب (۷۰۰–۹۰۰؛ ۵۲۸ مورد `font-black`) را ارث می‌برد؛ نیازمند تصمیم: گذر وزن روی موبایل یا اصلاح این DD — تصمیم باز در برنامهٔ `P94` |
| D-004 | تب حساب به‌صورت شیت | ❌ |

**قاعدهٔ اجرا:** پیاده‌سازی بعدی UI (`PL-06`/`PL-17`) ابتدا شکاف‌های بالا را می‌بندد (چیدمان موبایل، خوانندهٔ مینیمال، اندازهٔ متن، مهمان) و هر تصمیم تازه را ابتدا در این DD یا `docs/product/` ثبت می‌کند. تا آن زمان هیچ تغییر بصری حدسی ممنوع است و سبک موجود برای سطوحی که مرجع پوشش نمی‌دهد حفظ می‌شود.
