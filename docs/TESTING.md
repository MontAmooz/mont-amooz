# docs/TESTING.md — Test Commands & Hygiene Tests

> Only commands that actually exist in this repository (verified against `package.json`, `vitest.config.ts`, `playwright.config.ts`, 2026-11-28). Setup and DB workflow: [`docs/DEVELOPMENT.md`](DEVELOPMENT.md). Architecture context: [`docs/ARCHITECTURE.md`](ARCHITECTURE.md).

## 1. Test Suite Composition

| Suite | Location | Count (files) | Config |
|---|---|---|---|
| Unit | `tests/unit/` | 46 files | `vitest.config.ts` |
| Integration (API, ephemeral dev server + throwaway SQLite) | `tests/integration/` | 52 files | `vitest.config.ts`, helpers in `tests/helpers/server.ts` |
| E2E (Playwright, Chromium) | `tests/e2e/` | 44 specs | `playwright.config.ts`, infra in `tests/e2e/infra.ts`, `tests/e2e/server-main.ts` |

(Counts recount the directory; the three rows had fallen behind by several files.)

Latest recorded full-run results at stage `P21` acceptance (2026-11-28, `.diag/73-p21-verify.txt`): **vitest 500 tests passed**, **e2e 79 scenarios** (CI required checks `scan`,`quality`,`test`,`e2e` green).

`P40` added `tests/unit/db-sqlite.test.ts` (4 tests: WAL mode, busy timeout, a concurrent writer waiting without `SQLITE_BUSY`, and fail-soft init on an unopenable database).

`P42` added `tests/unit/sqlite-tool.test.ts` (5 tests, spawning the real `bun scripts/sqlite-tool.ts` CLI): multi-statement `exec` + integrity, online `backup` + integrity/content of the copy, refusal to overwrite an existing backup, corrupt file → non-zero exit, and usage errors → exit 2.

`P46` extended it with a `compare` test (identical DB + backup, then a post-backup write is reported) and added `tests/unit/restore-drill.test.ts` (3 tests, spawning `scripts/backup-db.sh` and `scripts/restore-drill.sh`): the newest backup restores into an identical database without touching the live one, no backup → failure, corrupt newest backup → failure.

`P47` added `tests/unit/migrate-db.test.ts` (8 tests, spawning `bun scripts/migrate-db.ts`): ordered apply on a fresh DB, idempotent rerun, refusal of a legacy DB without history until `--baseline`, checksum drift, unknown applied migration, transactional rollback of a failed migration, the committed baseline itself, and a missing migrations directory.

`P48` added `tests/unit/deploy-preflight.test.ts` (7 tests for the pure rules of `scripts/deploy-preflight.ts`): a complete HTTPS env passes, missing/placeholder/short `AUTH_SECRET`, demo seeding, insecure cookie behind HTTPS, Secure cookie without TLS, URL-shaped domain, missing OCR engine URL, and dotenv parsing.

`P99` added `tests/unit/feedback.test.ts` (15 tests for the pure core of `src/lib/server/feedback.ts`: evidence gate, answer validation, the «هنوز نمی‌دونم» exclusion, the public-threshold hiding of `top`, conflict detection, and the suggestion-slot state machine) and `tests/integration/feedback.test.ts` (7 tests: the 401/evidence/option/404 guards, «نمی‌دانم» upload producing null fields + the `awaitingCommunity=1` filter, the full 10-voter loop to a suggestion the author accepts, and the 20/24h daily cap).

`P104.1` added `tests/unit/edit-suggestions.test.ts` (20 tests for `src/lib/server/edit-suggestions.ts`: anchor replacement with the trimmed fallback and the honest `null` on a vanished anchor, the expiry decision (≥3 endorsements and ≥60% share auto-applies, otherwise plain expiry), the create guards (author/unreadable/no-approved-version/missing-anchor/rate-limit propagation/14-day deadline pin) and the lazy sweep with mocked `db` (EXPIRED without support, CAS auto-apply as an author-approved version labelled «خودکار» with contribution and bookmark notifications, the anchor-gone downgrade to EXPIRED, a lost claim skipped silently, and a sweep failure never breaking the read)) and `tests/integration/edit-suggestions.test.ts` (14 HTTP tests: the 401/author/missing-anchor/too-short/404 guards, create → 201 with base version + deadline, author notification, accept → new approved version 2 with the replacement text and a contribution row + suggester notification, reject path, the double-decide 400, the non-author 403, accept-after-anchor-vanished → 409 with no version created, and the vote lifecycle (author/suggester exclusion, changeable vote, `myVote`, decided → closed)).

`P104.4` updated the download e2e: `tests/e2e/pamphlet-formats.spec.ts` now asserts the single «دریافت PDF» button is enabled for markdown/html/latex/typst pamphlets and that no HTML button exists anywhere in the reader (ADR-0028 §۶); the 503-error scenario keeps its Persian role=alert and reusable button.

`P104.5` updated `tests/e2e/attachments.spec.ts` to the «دریافت» contract: the PDF-first landing tab is «دریافت» (was پیوست‌ها), the embedded PDF and the signed download flow run in that section, and deleting the attachment empties the file list inside the section («فایل پیوستی ندارد») instead of jumping back to محتوا.

`P104.6` added a version-cards scenario to `tests/e2e/pamphlet-detail.spec.ts` (now 4 tests): a fresh pamphlet (approved v1) → the «نسخه‌ها» tab → a simple card with the «چه عوض شد؟» label and the «مقایسهٔ دو نسخه» link; the six-tab test became the seven-sections test (دریافت replaced پیوست‌ها, تاریخچه became نسخه‌ها).

`P104.7` (wave-1 closeout) ran the full matrix on the stacked branch `feat/pamphlet-redesign-wave1` (2026-12-29): `bunx tsc --noEmit` clean, `bun run lint` 0, full `bunx vitest run` → 103 files / 1087 tests passed, full `bunx playwright test` → **147 passed (28.9 m)** — the seven new/updated specs (edit-suggestion, attachments, pamphlet-formats, pamphlet-detail, fork-mr, mobile, responsive-header, teacher-experience, contrast) all green inside the full run. The Hygiene Gate keeps its known local failure on the pre-existing editor checkpoint ref `refs/copilot/checkpoints/…` (P94 row; branch log scan = 0 AI identities; CI sees only the branch).

`P104.3` added `tests/unit/wording-guard.test.ts` (2 tests): the ADR-0028 §۵ wording guard walks every `src/**/*.{ts,tsx}` outside `/lab`, strips code identifiers and comments, and asserts zero occurrences of the forbidden Git vocabulary (فورک، ادغام، درخواست ادغام، کامیت، گیت‌هاب، گیت‌محور) on any user-facing surface; the second test asserts the new Persian phrases are present on the six key surfaces (pamphlet-view, navbar, requests-view, home-view, fork API). Future exceptions extend the file allowlist explicitly — the test is never weakened.

`P104.2` added `tests/e2e/edit-suggestion.spec.ts` (4 scenarios): a guest clicking either door (پیشنهاد اصلاح / ساخت نسخهٔ خودم) lands on the login dialog; a reader suggests → the author accepts in the UI → the public content carries the replacement (anchor gone, `latestVersionNumber` ≥ 2); a third user's ENDORSE vote is visible in the author's suggestions tab; and «ساخت نسخهٔ خودم» keeps the source title (no «(فورک)» suffix), sets `forkedFromId`, and shows the «این جزوه برگرفته از» banner. The spec creates a fresh author pamphlet via the create API (approved v1) so the suggestion anchor always matches public approved content. `pamphlet-detail.spec.ts` now asserts the six tabs (پیشنهادهای اصلاح replaced درخواست‌های ادغام). `tests/integration/fork-and-mr.test.ts` asserts the clean-title contract (`title === sourceTitle`, `description` contains «برگرفته از») and the new Persian error messages; `notification-triggers`, `pamphlet-formats`, `pamphlet-versioning-formats` and `related-pamphlets` follow the new wording.

`P99` also changed the pamphlet shape: `subject`/`teachingMethod`/`difficulty` can be `null` («نمی‌دانم — جامعه تصمیم بگیرد», ADR-0026). The `ui-regression-guards` unit test still passes because the lab page (now also the feedback card) keeps its `grid-cols-[…]` classes comma-free.

`P49` added `tests/unit/export-to-pg.test.ts` (6 tests): pure value mapping for null/booleans/numbers/datetimes/strings, BLOB refusal, INSERT rendering, and the CLI exporting a fixture DB with a counts file. The full rehearsal (`scripts/pg-rehearsal.sh`, real PostgreSQL) is manual and documented in `docs/DEPLOYMENT.md §10`.

`P50` extended `tests/unit/storage.test.ts` with `safeStorageKey` cases (plain name kept, directory parts stripped, `.`/`..`/empty rejected) after the storage read/delete path was hardened against key escapes.

`P51` added `tests/integration/security-headers.test.ts` (2 tests): the baseline headers and the CSP on an API response and on the HTML shell. The CSP's effect on real flows is covered by the e2e suite (86 passed locally with the CSP active).

`P52` added `tests/unit/edge-rate-limit.test.ts` (5 tests): fixed-window allow/block with `Retry-After`, window reset, per-key isolation, expired-bucket pruning at the store cap, and client-key derivation from `X-Forwarded-For`/`X-Real-IP`. The proxy itself is exercised by every integration test through the ephemeral server.

`P56` added `tests/unit/request-origin.test.ts` (6 tests): same-origin unsafe requests pass (with and without ports), cross-site, null/malformed Origin and unknown Host are rejected, safe methods and Origin-less (non-browser) requests are never blocked.

`P57` added `tests/unit/load-test.test.ts` (3 tests) for the pure load-test helpers (percentiles, CLI parsing/defaults/errors); the load run itself is a manual procedure in `docs/DEPLOYMENT.md §11`.

`P59` added `tests/integration/library.test.ts` (8 tests): 401 on every library/bookmark endpoint, idempotent manual add, missing pamphlet 404, hidden-pamphlet rules (author reads it, stranger cannot add, an existing entry stays with `available: false`), mark-opened, idempotent remove, per-user isolation, and bookmark independence from library membership.

`P61` added `tests/e2e/library.spec.ts` (3 Playwright cases: bookmark → saved → un-bookmark, add to library → version badge → unseen update → remove, anonymous login prompt) and extended `tests/integration/library.test.ts` with version/unseen assertions (the hidden-pamphlet cases now also unhide before finishing, since the suite shares one database).

`P62` added `tests/integration/approved-versions.test.ts` (4 tests, SQLite-only): public/anonymous readers see the approved version while the author sees the draft, public search does not match draft content, an author-published version stores the approver identity, a fork copies the approved content, and the library version badge ignores drafts.

`P63` added `tests/unit/reading-position.test.ts` (5 tests: heading slugs, position validation, stored-JSON tolerance, exact/nearest/percent restore) and `tests/e2e/reading-position.spec.ts` (scroll → saved anchor → reload restores the scroll); `tests/integration/library.test.ts` now also round-trips the position through `PATCH/GET /library/[id]` and rejects an invalid percent. It also added a 9th `migrate-db` case: an empty (comment-only) migration file is rejected instead of applied.

`P64` added `tests/unit/reader-cache.test.ts` (5 tests: round-trip, per-pamphlet isolation, malformed/expired entries dropped, offline label never says «آخرین», throwing storage tolerated) and `tests/e2e/reader-offline.spec.ts` (the detail API is aborted on reload and the labelled cached content appears).

`P65` added `tests/integration/version-notifications.test.ts` (2 tests: a published version notifies bookmarkers only, never the author or a non-bookmarker; a removed bookmark stops future notifications) and `tests/e2e/updates.spec.ts` (two API sessions: a teacher bookmarks, the author publishes v2, the teacher's updates page shows the real notification and opens the pamphlet).

`P66` added `tests/integration/version-history.test.ts` (3 tests: public approved list + diff, invalid/unknown comparisons, and a draft hidden from strangers but visible to the author) and `tests/e2e/version-history.spec.ts` (history page lists two approved versions and the comparison renders added/removed lines).

`P67` extended `tests/unit/reader-cache.test.ts` to 7 cases (explicit offline copy separate from the automatic cache; per-attachment PDF records; stale-version label that never says «آخرین») and `tests/e2e/reader-offline.spec.ts` to 2 (the interactive version is saved for offline and removed).

`P68` added `tests/integration/course-session-pamphlets.test.ts` (4 tests): a paid-course pamphlet is 404 until purchase, then readable and in the library with source COURSE (detach removes the entries); a free course keeps pamphlets public; only the course teacher can attach; session materials are readable only by the session's teacher/student, enter their libraries with source SESSION and disappear on detach.

`P69` added `tests/unit/pwa-manifest.test.ts` (3 tests: required manifest fields, 192/512/maskable icons on disk with matching PNG dimensions, service worker + apple icon present) and `tests/e2e/pwa.spec.ts` (manifest linked and served, every declared icon reachable, the service worker becomes active).

`P72` added `tests/unit/reader-tools.test.ts` (3 tests): registration order and context passing, duplicate-id rejection, and the no-op example rendering nothing. The reader mount point renders nothing while no tool is registered.

`P77` added `tests/unit/education-stages.test.ts` (4 tests: the three stages and their grade lists, stageForGrade over every grade, isStage/isValidStageGrade rejection, resolveStageForGrade derive/match/mismatch/error messages), extended `tests/unit/filter-taxonomy.test.ts` with the elementary subject set, added `tests/integration/education-stages.test.ts` (6 tests: omitted stage derived from grade, explicit stage persisted, mismatch/unknown stage/unknown grade rejected with the exact Persian errors, pamphlet list stage filter combined with grade, exam create derivation + list filter, exam update stage-only/mismatch) and `tests/e2e/education-stages.spec.ts` (2 cases: stage pill narrows the grade options + toolbar chip, changing the stage drops an incompatible grade). The seed gained ابتدایی/دانشگاهی demo content (2 pamphlets, 1 exam, 1 interactive lesson) while keeping every seed-integrity threshold.

`P78` added `tests/unit/filter-taxonomy.test.ts` (4 tests: the six current grades map to متوسطه, every existing subject reachable for at least one grade, the exact علوم set for هفتم–نهم versus every subject for دهم–دوازدهم, cascade-note text) and `tests/e2e/filters-ux.spec.ts` (6 Playwright cases: grade pill narrows subject options, incompatible subject reset with the persisted notice, active summary with a real result count + toolbar chips, clearing via the toolbar chip, mobile sheet cascade with the footer inside the viewport, no horizontal overflow and a bounded scrollable sidebar at 1280/1440×900); the home.spec grade test was moved from the combobox to the new grade pill.

The upload CTA press was added to `tests/e2e/home.spec.ts`: hovering the hero «بارگذاری جزوه» button must set `translate: 4px 4px` and collapse the 6px hard shadow, with `transition: all 0.15s` asserted so the reverse animation on mouse-out is the same transition, and moving the pointer away must return to idle (the class uses `!` because the unlayered `oeg-hard-shadow` rule beats the layered utility regardless of order).

`P79` added `tests/e2e/home-card-hover.spec.ts` (3 Playwright cases): at 1280px and 1440px, for «درس‌های تعاملی» and «معلم‌های برتر», hovering the first/middle/last card leaves the lifted card, its shadow extent and the 3px focus-ring room inside the scroll container's visible box and asserts the hover translate is actually applied; at 390px the page has no page-level horizontal overflow. Fails on `main` (`card.top 353 < scroller.top 357`) and passes with the padding + `scroll-px-4` fix; `RelatedPamphlets` shares the same fix.

`P93.2` added `tests/unit/markdown.test.ts` (11 tests against the shared server pipeline `src/lib/markdown.ts`): GFM table, task-list checkboxes (`disabled`), strikethrough, footnotes with refs/backref, fenced-code language classes, KaTeX math, safe inline HTML (`dir`, titled `<strong>`), http(s) images with `onerror` stripped, XSS payloads (script/iframe/form/`javascript:`/`data:`/inline style/`onclick`) removed, dangerous Markdown links rejected, and `highlightLanguageFor` alias/unknown mapping. The client viewer uses the same plugin list and schema from `src/lib/markdown-config.ts`; PrismLight highlighting lives in `src/components/edu/markdown-code.tsx`.

`P93.3` rewrote the Markdown cases in `tests/unit/extract-html.test.ts` (9 tests total): Markdown attachment → standalone safe RTL document (not `<pre>`), GFM table/task list/footnote kept, scripts/event handlers/`javascript:`/iframe/form/inline style stripped while safe `dir="ltr"` HTML and http(s) images stay, plain text still escaped `<pre>`, docx/python paths unchanged, PDF → null, and the 500k-char cap leaves the document shell intact. `extract.ts` delegates to `src/lib/markdown-preview.ts` (`renderMarkdownToSafeHtml` + trusted style block).

`P93.4` added `tests/unit/pamphlet-engine.test.ts` (6 tests: four formats + markdown default, optional format resolution, 200k cap + null-byte rejection, safe Markdown render vs pending non-Markdown, plain-text extraction, capabilities + null export stub) and `tests/integration/pamphlet-formats.test.ts` (7 tests against the ephemeral server: default `markdown`, explicit `latex`/`typst`/`html` stored and returned by detail + versions list, invalid format → Persian 400, oversized content → 400, new version keeps latest format or switches explicitly with per-version history, fork copies format, MR approval across formats → Persian 400). Migration `20261224120000_pamphlet_version_format` adds `PamphletVersion.format` default `markdown`.

`P93.5` extended `tests/unit/pamphlet-engine.test.ts` to 7 tests (Markdown HTML export with title/author/version header + sanitization, HTML export disabled for other formats, real PDF bytes when Chromium is present or `EngineUnavailableError` when not) and added `tests/integration/pamphlet-export.test.ts` (7 tests): public Markdown export → standalone safe HTML attachment with `private, no-store`/`nosniff`, `format=html` alias + invalid target 400, unknown pamphlet 404, hidden pamphlet 404 for strangers and 200 for the author, non-Markdown format 503, PDF bytes verified with local Chromium (the test falls back to asserting 503 when no Chromium exists), and default target = pdf.

`P93.6` added `tests/unit/pamphlet-html.test.ts` (5 tests: allowlist keeps safe document markup, strips scripts/style/iframe/form/button/event handlers/`javascript:`/`data:`/inline styles; standalone doc with escaped title; engine safe render + plain text; sanitized HTML export; HTML → PDF bytes when Chromium exists) and `tests/integration/pamphlet-html.test.ts` (6 tests: stored content sanitized + `renderedHtml` safe RTL document, scripts-only HTML rejected as too short, new HTML version sanitized too, `renderedHtml` null for Markdown, HTML export standalone with header, PDF bytes or 503 without Chromium). `pamphlet-engine` unit tests now cover HTML render/export capabilities; the 503 test for not-yet-enabled formats uses `typst`.

`P93.7` added `tests/unit/pamphlet-latex.test.ts` (9 tests: complete-document validation vs fragments, rejection of `\input`/`\include`/`\openin`/`\openout`/`\write18`/`\directlua`/`\lstinputlisting`/`\includepdf`/`\subfile` and shellesc/import/verbatimio packages, safe math/graphics kept, plain-text extraction without comments/commands, PDF-only targets, HTML export rejection, Persian compile error without server paths, real PDF bytes with XeLaTeX, write18 blocked) and `tests/integration/pamphlet-latex.test.ts` (6 tests: complete LaTeX stored with `renderedHtml` null, fragment and dangerous macros → Persian 400, new version validated, HTML export → 400, PDF bytes or 503 without XeLaTeX, broken document → 400 Persian compile error). `pamphlet-engine` unit tests now treat LaTeX as render/export enabled; `pamphlet-formats` integration uses a complete LaTeX document.


`P93.8` added `tests/unit/pamphlet-typst.test.ts` (9 tests: non-empty validation vs empty, rejection of `read`/`image`/`include`/`import`/`plugin`/`sys`/`bibliography`/`csv`/`json`/`toml`/`xml`/`yaml`/`cbor` and `@preview` imports, safe set/show kept, plain-text extraction without commands/markup, PDF-only targets, HTML export rejection, Persian compile error without server paths, real PDF bytes with typst, foreign-file access blocked) and `tests/integration/pamphlet-typst.test.ts` (6 tests: non-empty Typst stored with `renderedHtml` null, empty content and dangerous directives → Persian 400, new version validated, HTML export → 400, PDF bytes or 503 without typst, broken document → 400 Persian compile error). `pamphlet-engine` unit tests now treat Typst as render/export enabled.

`P93.9` added `tests/integration/pamphlet-versioning-formats.test.ts` (8 tests: versioning + raw line diff for LaTeX/Typst/HTML with both formats in the response, cross-format diff, fork copies format/content for all three formats, MR detail reports source/target format and cross-format approval returns the Persian 400, search finds body words in LaTeX/Typst/HTML and ignores command/attribute names, OCR draft apply on a LaTeX base creates a Markdown version and keeps the LaTeX base).

`P93.10` extended `tests/unit/reader-cache.test.ts` (10 tests now: generated export download records under `export:pdf`/`export:html`, labels with file type, «نسخهٔ N», relative time and online-version note when stale but never «آخرین», per-record removal deleting the last storage key, clear-all per pamphlet, unknown-id and broken-storage safety).

`P93.11` added `tests/e2e/pamphlet-formats.spec.ts` (4 Playwright cases: Markdown text + both download buttons enabled, HTML sandboxed iframe + both buttons enabled, LaTeX/Typst show either the PDF preview iframe or an accessible `role="alert"` error while the HTML button is disabled with a reason, and an intercepted 503 export failure is announced as `role="alert"` and leaves the button usable). Existing unit/integration suites already cover each format (`pamphlet-html`, `pamphlet-latex`, `pamphlet-typst`, `pamphlet-engine`, `pamphlet-formats`, `pamphlet-export`, `pamphlet-versioning-formats`).

`P93.12` extended engine/deploy-preflight units and seed-integrity integration tests: seed contains Markdown/HTML/LaTeX/Typst samples (checked through the public API), `PAMPHLET_ENGINE_DISABLE` disables create/version/fork/export for listed formats (`xelatex` alias, capabilities follow tool availability + flag), and `deploy-preflight` reports the rollout flag as a warning; the stale Typst export test now accepts PDF when `typst` is installed.

`P92.1` added `tests/e2e/hydration.spec.ts` (2 Playwright cases: `#/` and `#/courses` emit no React hydration console error after the mount-time `/api/v1/auth/me` call). Passed on a fresh E2E stack (`2 passed`) and on a local production build (`bun run build` + `next start`); F-04 did not reproduce on current `main` (the 2026-12-22 evidence came from a reused stale stack).

The API hot-paths performance pass added `tests/unit/access-batch.test.ts` (9 tests: every branch of the shared access rule — public/hidden/paid-course/session/anonymous/admin — the single-vs-batch equivalence of `canReadPamphlet`, and the N+1 guard that 1000 pamphlets resolve in at most 5 queries with no per-row `findUnique`), extended `tests/integration/version-notifications.test.ts` with a third case (every bookmarker gets exactly one notification from a single publish; the author's self-bookmark stays excluded), and added `scripts/perf-hot-paths.ts` — a bounded before/after benchmark (HTTP p50/p95 plus Prisma query counts) for `GET /api/v1/library` and `POST /api/v1/pamphlets/[id]/versions`. Run it with `TEST_PORT=<free port> bun scripts/perf-hot-paths.ts --json out.json` on both sides of a change; it spawns the same ephemeral server as the integration suite and cleans up after itself.

`P92.7`, `P92.10` and `P94.8`–`P94.10` (the small defects of the 2026-12-25 UI verification, local branch `fix/ux-secondary-defects`) added `tests/unit/ui-regression-guards.test.ts` — 2 source guards for things a browser alone could expose: no `grid-cols-[…,…]` comma form anywhere under `src/` (a comma is not a track separator, so the six layouts that used it had compiled to an empty rule since the first release), and the `--font-mono` / `.oeg-mono` stacks list Vazirmatn right behind JetBrains Mono, which ships no Persian glyphs. Three e2e specs gained assertions: `notifications.spec.ts` (the bell popover carries `aria-expanded`, closes on Escape and returns focus to the bell), `auth-hardening.spec.ts` (the remember-me box starts unchecked on desktop; a new 390×844 case opens the dialog from the drawer and finds it checked — PD-0006 #1), and `pamphlet-create.spec.ts` (the wizard shows «حداقل ۳۰ نویسه لازم است.» under the editor, blocks a 5-character content with the field error and stays on step 1). Two traps met on the way: `getByRole("alert")` is a strict-mode locator and also matches Next's route announcer, so match the text with `filter({ hasText })`; and the content minimum is one shared constant (`PAMPHLET_CONTENT_MIN_LENGTH`), the forms used to accept 10 characters where the API rejects under 30. Local results: `bun run test` 92 files / 943 tests passed; the 16 affected e2e specs ran 59 tests with one failure caused by that ambiguous locator, and `pamphlet-create.spec.ts` passed 4/4 after the correction.

Phase A of the `P94` readability plan (branch `fix/p94-phase-a-mobile-readability`) made the dark mobile shell correct on every page and added the guard that keeps it that way. `P94.1` converted `src/components/edu/auth-dialog.tsx` to the flipped tokens (`bg-card` fields, `border-edge` frames, the gold note's light counterpart below `lg`) and added a 390×844 case to `tests/e2e/auth.spec.ts`: the dialog renders on the dark canvas (`rgb(11, 11, 11)`) inside a `#151515` field with both the typed text and the placeholder at ≥ 4.5:1 (typed text measured 1.13:1 before). The two new phone-viewport cases live in their own `test.describe` with `test.use({ viewport })` — `test.use()` is describe-scope-only and a body-level call fails the test at start-up.
`P94.2` converted `src/components/edu/welcome-view.tsx` (card, progress dots, start-cards, hard shadow via `--edge`) and made the «رد کردن» skip button a real 44px target (`min-h-11 min-w-11` with negative margins so the row height is unchanged); `tests/e2e/welcome.spec.ts` pins the size on a phone viewport — `P92.5`'s welcome item. 

`P94.3`–`P94.5` converted the exams/lessons, market/merge-request and privacy/terms listings; the mobile audit counts went 27/29, 34/16 and 28/21 → 0, and the market page's smallest text went 11px → 12px.

`P94.6` added the automated guard: `tests/e2e/contrast-audit.ts` audits text nodes plus typed input text and placeholders against the composited background (disabled, `aria-hidden`/`inert`/`sr-only` content excluded; a non-empty pass is confirmed once 1.5s later so mid-load frames settle), and `tests/e2e/contrast.spec.ts` walks the public routes and the auth dialog at 390 and 1440px — every failure must match a named exception with a reason and a task (the decorative step numerals; the desktop brand pairs awaiting `P94.11`), and an exception that stops matching anything fails the spec. `tests/unit/mobile-shell.test.ts` now covers 21 files with whole-token matching, and the status-chip maps in `src/lib/constants.ts` gained `max-lg` counterparts (`#E8C97A` gold ink, `#4ADE80` success, `#F87171` danger) with their neutral entries moved to tokens.

`P94.7` converted the remaining components (the signed-in views, the booking/subject/user pages and the OCR/classroom/lesson players) with the same mapping and inverted the intentional dark fills (`bg-ink text-white` → `bg-foreground text-background`, identical on desktop and light-on-dark below `lg`); the destructive toast and button fills keep a readable label below `lg` (the toast darkens its fill there, because its description sits at `opacity-90` and a dark label on the light-red fill would measure 4.12:1), and the empty-rating stars use tokens. The mobile audit stands at 4 below-AA texts service-wide — all four the decorative how-it-works numerals.

`P92.2` + `P92.3` (ADR-0024, the `200` + `null` absent-resource contract) updated the API tests: `tests/integration/library.test.ts` adds `GET /library/:id` to the anonymous-401 loop, asserts a readable pamphlet without an entry returns `200 { entry: null }` (the old 404 case for a stranger), keeps `404` for a missing or hidden pamphlet (including a stranger's existing entry after hide), and adds a dedicated contract case (missing → 404, hidden → 404 for a stranger, author reads their own hidden pamphlet → 200 null); `tests/integration/auth.test.ts` expects `200 { user: null }` for missing and forged cookies and pins that another protected route (`/library`) still returns 401; `session-version.test.ts` and `reports.test.ts` assert the `200 { user: null }` contract for stale/suspended sessions. E2E: `tests/e2e/hydration.spec.ts` now asserts the anonymous `/auth/me` response is 200 with `{ user: null }`, and `tests/e2e/reading-position.spec.ts` records the reader's `GET /library/:id` responses and requires every one to be 200 (no 404 noise for a signed-in non-member).

`P91.1` extended the navigation e2e: `tests/e2e/mobile.spec.ts` asserts that at 390px the drawer holds no visible link for the four bottom-tab destinations (`#/`, `#/library`, `#/courses`, `#/sessions`), keeps the non-tab destinations (`#/market`, `#/exams`, `#/lessons`, `#/saved`, `#/requests`), and that the header search button opens the `#mobile-search` field (focused, not the drawer), submits on Enter to `#/?q=…` and closes; `tests/e2e/responsive-header.spec.ts` adds the 390px drawer check and requires `#/sessions` among the drawer links at 1024px (no bottom tabs between `lg` and `xl`). The drawer description is now «منوی ناوبری مُنت‌آموز».

`P92.4` added a phone-viewport case to `tests/e2e/mobile.spec.ts`: for a guest «ورود \| ثبت‌نام» is the first interactive item in the drawer; after registering (and skipping the welcome) the drawer shows the «حساب من» label and direct links for «ذخیره‌شده‌ها»، «پیشرفت من»، «کیف پول» و «یادگیری من»، while «کتابخانه» stays the bottom tab.

`P92.5` added a phone-viewport case to `tests/e2e/mobile.spec.ts` that measures the remaining touch targets at 390px: the header logo link, the drawer close button, the auth-dialog tabs and close button (measured after the zoom-in animation settles), and the four merge-request filter tabs are each at least 44×44px (height only for tabs).

`P91.4` added a `tests/e2e/home.spec.ts` case for the hero hierarchy: exactly one primary action carries `oeg-hard-shadow` (the upload button), the outlined secondary «شروع کنید — رایگان» has no hard shadow, and the underlined «چطور کار می‌کند؟» link scrolls `#how-it-works` into view.

`P91.6` added a `tests/e2e/home.spec.ts` case: the home `main` has no «آمار پلتفرم» region any more, and the footer's `[aria-label="آمار پلتفرم"]` line shows Persian digits with the four labels.

`P91.7` made the filter groups collapsible and updated the filter e2e: `tests/e2e/filters-ux.spec.ts` adds a case that every group starts `aria-expanded="false"` with no chips rendered, that opening «پایهٔ تحصیلی» renders the pills, and that `#/?grade=دهم` opens its group with «دهم» pressed; the other filter cases open the group before picking (desktop rail and mobile sheet). `tests/e2e/home.spec.ts` (grade filter) and `tests/e2e/education-stages.spec.ts` open the grade/stage groups before clicking a pill.

`P92.8` added one assertion to the student attempt case in `tests/e2e/exams.spec.ts`: right after «ارسال پاسخ‌ها» the confirmation toast «پاسخ‌های شما ثبت شد» must be visible (the `.first()` match because toasts render twice), before the result URL and the «۴ از ۱۰» grade are asserted.

`P92.6` added a `tests/e2e/auth.spec.ts` case: anonymous taps «بارگذاری جزوه» → the auth wall shows the upload hint → register with a fresh account → the app lands on `#/create` and the welcome title never appears. The plain-login welcome flow is still pinned by `tests/e2e/welcome.spec.ts`.

`P92.9` added `tests/integration/config.test.ts` (1 test: `GET /api/v1/config` is anonymous, 200, and returns `demoCredentials` equal to whether the server env has `DEMO_CREDENTIALS=1`) and a `tests/e2e/auth.spec.ts` case: with the e2e stack flag on the login dialog shows the «حساب نمونه برای تست» hint; with `**/api/v1/config` intercepted to `{ demoCredentials: false }` the hint is absent, the register tab links «حریم خصوصی» and «شرایط استفاده», and the privacy link closes the dialog and lands on `#/privacy`.

`P92.11` measured the production build: the repo is copied to a fresh temp dir (excluding `.next`, `db`, `docs`, `.ux-testing`; `tests/` is kept because `scripts/perf-hot-paths.ts` type-checks against it), a throwaway SQLite DB is pushed and seeded, `bun run build` runs, `next start -p 3200` serves it, and Playwright Chromium loads `/` seven times in fresh contexts recording navigation timing and the time until the first pamphlet card is visible. Result 2026-12-26: TTFB p50 5ms / p95 22ms, FCP p50 80ms / p95 140ms, load p50 178ms / p95 228ms, first card p50 257ms / p95 564ms, ~706 KB transferred. Build note: a copy without `tests/` fails the build type check on `scripts/perf-hot-paths.ts`.

`P95` (request logging, PR-3.1) added `tests/unit/request-log.test.ts` (16 tests: request-id sanitising/generation/trimming, UUID fallback, path-only URL stripping incl. absolute URLs, `headerValue`, access-log JSON fields/levels with 5xx → `error` and 4xx → `warn`, no query/email/token/cookie/Authorization/IP in the line, `http.request_error` fields + error-message scrubbing of query/email/Bearer/secret pairs, unknown-id fallback, `proxy.ts` forwarding the incoming/trimmed id upstream (`x-middleware-request-x-request-id`) and on responses incl. health bypass/generated id/early 403, and the real Node HTTP hook capturing console output: 503 status/duration with sanitised path and no PII, malformed incoming id replaced with UUID on 200, non-API paths ignored, aborted request logged as 499, idempotent install) and `tests/integration/request-log.test.ts` (5 tests against the ephemeral server: generated id on `/health`, sane incoming id echoed with query/secrets not reflected, unsafe id replaced, early proxy 403 still tagged, unknown API 404 and anonymous 401 labelled). Early-origin 403 and health bypass/id propagation unit cases live in `tests/unit/request-log.test.ts`; the P52 check that `/metrics` stays throttled is in `tests/unit/metrics.test.ts`. Focused run: `bunx vitest run tests/unit/request-log.test.ts tests/integration/request-log.test.ts` → 2 files / 21 tests passed.

`P96` (base metrics, PR-3.2, ADR-0025) added `tests/unit/metrics.test.ts` (6 tests: zero snapshot with uptime + OCR queue depth, request/5xx/latency aggregation, latency rounding and invalid-duration/uptime sanitising, OCR status aggregation with `active = queued + running`, the P52 edge-guard check that `/api/v1/metrics` is still throttled at 600/10 s while `/api/v1/health` keeps its bypass, and `resetMetrics`) and `tests/integration/metrics.test.ts` (2 tests against the ephemeral server: anonymous 200 with `Cache-Control: no-store`, exact top-level key set with no PII, `requests.errors5xx <= total`, `latencyMs.count === requests.total`, `ocr.active === queued + running`, plus counters advancing after two completed API requests). Focused run: `bunx vitest run tests/unit/metrics.test.ts tests/integration/metrics.test.ts` → 2 files / 8 tests passed; all four observability files → 4 files / 29 tests passed. Full local run on the branch (2026-12-26): `bunx vitest run` under the shared test lock → 97 files / 1019 tests passed (238 s), proving the instrumentation hook records counters and the proxy request-id forwarding caused no API regressions.

`P97` removed the `attachments` e2e flake without touching app code: test 1 of `tests/e2e/attachments.spec.ts` registered `waitForResponse(/download)` after `await tab.click()`. Radix `TabsContent` unmounts the inactive iframe, so the click remounts it and starts a fresh signed-URL GET; the wait now runs in `Promise.all` before `tab.click()` (explicit 20s timeout) beside the iframe-visibility assertion — and the earlier standalone click on the already-selected tab is removed so the selecting click is what starts the fetch after the wait is armed; the test timeout dropped 180s→60s (the earlier 90s→180s raise had not removed the race). Verified locally on a fresh stack after the final fix removed the extra click: `bunx playwright test tests/e2e/attachments.spec.ts --repeat-each=3 --retries=0` — 9 passed (1.6m).

`P99` re-verified `P51`/`P52` on the current code with real evidence and added the missing proxy/e2e checks. `tests/integration/edge-rate-limit.test.ts` (1 test) sends `EDGE_MAX_REQUESTS + 1` requests with a dedicated `X-Forwarded-For` key (`203.0.113.98`) through the ephemeral dev server's real proxy layer to `/api/v1/config`, asserting 600 × 200 and the 601st `429` with a numeric `Retry-After` + «بیش از حد مجاز» body, then that the same key stays blocked while another key (`203.0.113.99`) and the exhausted key on `/api/v1/health` both return 200; the route is warmed with a third key, the flood is batched to stay inside the 10 s window, and the TEST-NET-3 keys never collide with the random 10.x keys used by the rest of the suite. `tests/e2e/security-headers.spec.ts` (1 test) asserts the CSP header on the document response and zero `securitypolicyviolation` events across the home page and opening the auth dialog/register tab. Commands and results (2026-12-26): `flock /tmp/oeg-test.lock -c 'bunx vitest run tests/integration/security-headers.test.ts tests/integration/edge-rate-limit.test.ts tests/unit/edge-rate-limit.test.ts'` → 3 files, 8 passed (11.3s); `flock /tmp/oeg-test.lock -c 'bunx playwright test tests/e2e/smoke.spec.ts tests/e2e/security-headers.spec.ts tests/e2e/auth.spec.ts'` → 9 passed (1.1m); `bunx tsc --noEmit` and `bun run lint` clean. No product defect found; `next.config.ts` CSP and `src/proxy.ts` guard behavior are unchanged.

Integrated run on the stacked `chore/backlog-followups` branch (2026-12-26, after combining the backfill and `P95`–`P99`): `bunx tsc --noEmit` and `bun run lint` clean; full `bunx vitest run` → 98 files / 1020 tests passed (115.87 s); full `bunx playwright test` → 135 passed (11.9 m). One earlier full vitest attempt had a transient 20 s Chromium PDF-export timeout on the external image in `tests/integration/pamphlet-html.test.ts`; that file passed on rerun and the clean full rerun passed with no code change.

`P100` added `tests/e2e/error-surfaces.spec.ts` (11 tests: unknown URL ۴۰۴ with its request path, unknown hash route ۴۰۴, chrome navigation from a server ۴۰۴ to the root, login on a server ۴۰۱ page returning to the root, anonymous `#/session` / `#/exam/.../result/...` / `#/edit` ۴۰۱ gates, anonymous protected route ۴۰۱ → login → resume on `#/wallet`, signed-in non-admin ۴۰۳ on `#/admin`, API ۴۲۹ then ۵۰۳ `ErrorBox` titles with retry, network vs offline copy plus the offline banner, mid-session ۴۰۱ reopening the expiry dialog, and inline login validation with `aria-invalid`/`aria-describedby`). `P101` added `tests/e2e/toast.spec.ts` (1 test: the welcome toast renders the pixel skin/progress strip and closes from its labelled «بستن نوتیفیکیشن» button). `P100` also raised the `reader hides the bottom nav` test timeout in `tests/e2e/mobile.spec.ts` from the default 45s to 90s: the root page now carries the error-route client chunks and the second cold navigation on the local Next dev stack takes ~50s; the assertion is unchanged. Local run on `feat/error-surfaces-toast` (2026-12-28): `bunx tsc --noEmit` clean, `bun run lint` 0, focused `bunx playwright test tests/e2e/error-surfaces.spec.ts tests/e2e/toast.spec.ts` 12 passed, full `bunx vitest run` 100 files / 1051 tests passed (124.69 s), full `bunx playwright test` 147 passed.

## 2. Commands (package.json scripts)

```bash
bun install                      # deps (CI restores node_modules from release artifact v0.3.0-deps — ADR-0010)

bun run lint                     # eslint (0 problems expected)
bun run test                     # vitest run — unit + integration
bun run test:watch               # vitest watch mode
bun run test:coverage            # vitest + coverage (informational — ADR-0009)

bunx playwright test             # e2e (Playwright; not a package.json script — run via bunx)
bunx playwright test tests/e2e/exams.spec.ts   # single spec (solo rerun for flake triage)

bash scripts/ci-local.sh         # mirrors every required GitHub check locally (scan, tsc, lint, hygiene, commits, test, e2e, compose)
bash scripts/ci-local.sh --fast  # the same without the e2e suite
```

### 2.1 CI trigger scope and cost (P75)

- **`test`, `quality`, `e2e` run on `pull_request` only.** `main` is protected with strict required checks (`scan`, `quality`, `test`, `e2e`), so the merged tree is the tree the PR checks already tested. The old `push: main` triggers re-ran the whole suite (~11 runner-minutes) after every merge.
- **Docs-only PRs skip the heavy steps.** When every changed file matches `*.md`, `docs/**` or `design-explorations/**`, the required jobs still run and report success (~15 s: checkout + diff) but skip dependency restore, type check/lint, test and e2e.
- **Fast guards stay everywhere.** `hygiene` and `scan` also run on `push: main` (a few seconds, post-merge safety net); `commit-lint` runs on every PR. All workflows now cancel superseded runs of the same ref (`concurrency.cancel-in-progress`).
- **Quota note:** GitHub-hosted standard runners are free for public repositories (no monthly minute cap); private repositories on the Free plan include 2,000 minutes/month. The scope above saves queue time/compute, not billed minutes on this public repo.

### 2.2 Manual OCR evaluation (P31.9) — not a required CI check

The OCR evaluation harness runs the real preprocessing + engine adapter over image/PDF fixtures
with expected Markdown and reports accuracy metrics. It needs no database and no worker. Details
and metric definitions: [`docs/research/ocr-eval-baseline.md`](research/ocr-eval-baseline.md).

```bash
bun scripts/ocr-eval.ts --engine fake --fixtures tests/ocr-eval/fixtures --no-thresholds  # plumbing self-check
OCR_ENGINE_URL=http://127.0.0.1:8123 bun scripts/ocr-eval.ts --engine http                # real engine (Surya 2.5 on llama.cpp CUDA)
```

The fake self-check is also covered by `tests/unit/ocr-eval.test.ts`; accuracy against a real
model is only measured manually.

Dev/build/DB scripts (`bun run dev`, `bun run build`, `bun run db:push`, `bun prisma/seed.ts`, …): see [`docs/DEVELOPMENT.md`](DEVELOPMENT.md).

### 2.3 Hero search scroll behavior (P76)

- The home hero search scrolls to the `#search-results` header only on explicit submit (click «جستجو» or Enter in the hero form). Typing/debounce, filters, pagination, navbar search and direct URL loads never scroll.
- `tests/e2e/home-search.spec.ts` covers: submit-scroll (header in viewport, `scrollY > 0`, header text, URL carries q, clear button removes q), typing-no-scroll, and direct-load-no-scroll.

## 3. Known Environmental Lessons (read before long test sessions)

1. **`/tmp` exhaustion masquerades as route 404s** — check `df -h /tmp` before/after suites; never leave `node_modules-ci.tgz` in `/tmp` (full story + fix commands: [`docs/DEVELOPMENT.md`](DEVELOPMENT.md) § `/tmp` Disk Exhaustion).
2. **Full-run compile-race 404s** — dynamic routes (e.g., exam `submit`) can return Next's HTML 404 in full E2E runs while solo runs pass (documented in `tests/e2e/infra.ts:318`; e.g. `.diag/71-p21-preflight.txt`). Triage: solo rerun of the failing spec before suspecting code.
3. **CI artifact freshness** — after `bun.lock` or `prisma/schema.prisma` changes, the `v0.3.0-deps` artifact must be rebuilt and re-uploaded, or CI sees stale deps (ADR-0010; rebuild/upload commands in `docs/DEVELOPMENT.md`).
4. Vitest must **inherit `AUTH_SECRET`** from the ambient `.env` (workers do not read the file themselves).

## 4. Hygiene Tests

### 4.1 Contributor Hygiene Test

Script: [`scripts/check-contributors.sh`](../scripts/check-contributors.sh) — scans every author/committer identity in the full Git history (`git log --all`) and fails only when an identity names an AI agent, model or bot. Human identities are accepted, so a contributor from a fork is not blocked by an allowlist.

```bash
bash scripts/check-contributors.sh
bash scripts/check-contributors.sh --self-test   # heuristic sanity check
```

- Detection (policy: [`docs/adr/0022-contributor-identity-ai-only-denylist.md`](adr/0022-contributor-identity-ai-only-denylist.md), supersedes ADR-0013) is a case-insensitive denylist in `AI_IDENTITY_PATTERN`: standalone `AI`, `agent`/`assistant`, and known vendor/tool names (OpenAI, Anthropic, Claude, Copilot, Cursor, Gemini, Llama, Qwen, DeepSeek, Mistral, Grok, Devin, Aider, OpenHands and similar). Token boundaries keep human names like «Botan»، «Aidin» و «Zainab» out, and non-AI automation identities (`dependabot[bot]`, `renovate[bot]`, `github-actions[bot]`, GitHub web-flow) pass.
- The maintainer's own commits use the canonical identity `Mohammadreza Montajebi <mohammad.montajebii@gmail.com>`; contributors commit under their own human identity.
- **Current output (policy 2026-12-21, task `P85`):**

```
Contributor hygiene: OK (no AI identities in the Git history).
```

(Historical: ADR-0013's exact allowlist and the pre-`P22` failure classes are recorded in `docs/ROADMAP_RECOVERY.md §9`. No history rewriting was performed for either policy.)

### 4.2 Text Hygiene Test (no AI-tool names in commit messages / docs)

Two layers exist and are enforced:

- **Local hook:** `.githooks/commit-msg` (active via `git config core.hooksPath = .githooks`) — rejects commit messages containing AI agent/model names and `Co-Authored-By` trailers referencing agents/bots. Never bypass with `--no-verify` — CI rejects the PR.
- **CI:** `.github/workflows/commit-lint.yml` enforces the same rule on every PR.

Manual scan of the tracked working tree (useful before pushing doc changes):

```bash
git ls-files -z | xargs -0 grep -inE 'claude|chatgpt|gpt-[0-9]|openai|anthropic|copilot|cursor[- ]ai|gemini|codex|aider|windsurf|devin|z-ai'
```

Known documented self-matches (not violations): the blocklists themselves (`.githooks/commit-msg`, `.github/workflows/commit-lint.yml`, `scripts/check-contributors.sh`, `docs/adr/0022-contributor-identity-ai-only-denylist.md`, `docs/GIT-STRATEGY.md §3` — naming the banned tools is the control's function), the archived agent-instruction files under `docs/archive/` (root copy retired 2026-11-28 to `docs/archive/2026-11-post-recovery/`; `AGENTS.md` is the single agent-instructions file — `docs/ROADMAP_RECOVERY.md §9.6-4` resolved), and the unused dependency `z-ai-web-dev-sdk` in `package.json` (removal is a code change, pending decision). Full findings table: `docs/ROADMAP_RECOVERY.md §9.2`.

### 4.3 Registration Status

| Layer | Contributor identity check | Text hygiene |
|---|---|---|
| Local pre-commit | manual run of `scripts/check-contributors.sh` (mandatory per `DEVELOPMENT_ORCHESTRATION_PROTOCOL.md §9`) | ✅ `.githooks/commit-msg` active |
| CI | ✅ **wired** (2026-11-28, task `P22`): `.github/workflows/hygiene.yml` — job `hygiene` runs the script with `fetch-depth: 0` on every PR to `main` and every push to `main` | ✅ `commit-lint.yml` |

Both CI layers must stay green alongside `scan`,`quality`,`test`,`e2e`. `hygiene` is intended as a required check for `main`; adding it to the branch-protection list is a one-time UI action (Settings → Branches → Required status checks, context `hygiene`) — automation tokens hold Administration read but not write, so agents cannot toggle it via API (recorded in `PROJECT_STATUS.md §J`).

## 5. Recorded Gate Pattern (stage acceptance)

Preflight (clean tree, `/tmp` headroom, vitest + e2e baselines, services `:3000`/`:3003`, seed counts, no-fallback-secret, required checks, artifact freshness, lockfile/schema diff) → implementation → local gate → squash-merge PR → post-merge verify (test counts, artifact state, DB counts) → `backup-post-pN` bundle in `.diag/`. Example artifacts: `.diag/71-p21-preflight.txt`, `.diag/73-p21-verify.txt`.

## 6. اجرای مجموعه روی PostgreSQL (P58، PR-8.3)

مسیر پیش‌فرض SQLite است؛ این رویه اختیاری است و کلاینت Prisma را برای provider پستگرس تولید می‌کند، پس **هرگز در checkout اصلی اجرا نشود** (کلاینت dev را بازنویسی می‌کند). یک کپی جدا با `node_modules` واقعی (نه hardlink) بسازید:

```bash
# ۱) یک دیتابیس تست اختصاصی (نام باید test داشته باشد؛ helper وگرنه refuse می‌کند)
docker run -d --rm --name montamooz-pg-test \
  -e POSTGRES_PASSWORD=test -e POSTGRES_DB=montamooz_test \
  -p 127.0.0.1:55432:5432 postgres:16

# ۲) کپی جدا (نمونه؛ مسیر دیگر هم آزاد است)
T=/tmp/pg-suite && rm -rf $T && mkdir -p $T
rsync -a --exclude=.next --exclude=.git --exclude=db --exclude=coverage \
  --exclude=test-results --exclude='*.log' --exclude=design-explorations ./ $T/
rsync -a node_modules/ $T/node_modules/

# ۳) کلاینت را برای پستگرس تولید کنید
cd $T
sed -i 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma
DATABASE_URL=postgres://postgres:test@127.0.0.1:55432/montamooz_test bunx prisma generate

# ۴) مجموعهٔ integration را روی پستگرس اجرا کنید
TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:55432/montamooz_test \
AUTH_SECRET=pg-suite-secret-at-least-32-bytes-long bunx vitest run tests/integration

# ۵) پاک‌سازی
docker rm -f montamooz-pg-test; rm -rf $T
```

- helper (`tests/helpers/server.ts`) وقتی `TEST_DATABASE_URL` ست باشد، اسکیمای کپی‌شده را به provider پستگرس سوییچ می‌کند و با `db push --force-reset` دیتابیس تست را از نو می‌سازد. URL غیر-test عمداً رد می‌شود تا دیتابیس واقعی پاک نشود.
- شش فایل OCR و دو تست زمان‌محور (`admin`، `exam-attempts`) فایل SQLite را مستقیم دست می‌زنند؛ روی این اجرا skip می‌شوند (`TEST_DATABASE_URL`) و همچنان در اجرای SQLite پوشش دارند.
- **نتیجهٔ ثبت‌شده (2026-12-17):** `29 passed | 6 skipped` فایل و `377 passed | 87 skipped | 0 failed` تست. تست‌های واحد وابسته به `bun:sqlite`/`db/custom.db` (sqlite-tool، migrate-db، restore-drill، db-sqlite) بخشی از این اجرا نیستند.
- ورودی‌های DB با نام `oeg-test-*` در این حالت ساخته نمی‌شوند؛ دیتابیس تست پستگرس بین اجراها از نو reset می‌شود.
