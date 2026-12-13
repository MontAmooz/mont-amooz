# PROJECT STATUS

> **This file is the single source of truth for execution state.** Evidence appendix: `docs/ROADMAP_RECOVERY.md`. Workflow rules: `DEVELOPMENT_ORCHESTRATION_PROTOCOL.md`. Doc responsibilities: `PROJECT_DOCUMENTATION_GUIDE.md`.
> Created 2026-11-28 by task `META-DOC-BOOTSTRAP-RECOVERY`. All changes from that task were left **uncommitted** by that task's constraint (no commit/push) and were committed on 2026-11-28 via task `P22` (PR `#24`).

## A. Project Overview

| Field | Value |
|---|---|
| Name | مُنت‌آموز / MontAmooz (formerly OpenEduGit; renamed in stage `P6`) |
| Purpose | Persian/RTL, Git-inspired collaborative platform for Iranian school handouts (pamphlets), evolving into a teaching marketplace + interactive learning platform |
| Main goal | Free, community-curated layer of supplementary educational content; revenue from services (classes/courses), core stays free (AGPLv3 / CC BY-SA 4.0) |
| Tech stack (from manifests only) | Next.js ^16.1.1 (App Router, Turbopack, standalone) · React ^19 · TypeScript ^5 · Tailwind CSS ^4 · Prisma ^6.11.1 + SQLite (`db/custom.db`) · HMAC-SHA256 session cookie · socket.io 4.8 mini-service (`mini-services/classroom-service`, :3003) · Bun ≥1.3 / Node ≥20 · Vitest ^5 + Playwright 1.64.1 |
| Repository path | `/home/mompateji/GitM0nt/open-edu-git` |
| Remote | `git@github.com:MontAmooz/mont-amooz.git` (branch `main`, protected: PR + required checks) |
| Last Updated | 2026-12-12 |

## B. Current State

- **Stage:** post-`W1` (production foundations, completed 2026-12-13: `P24` roadmap/ADR-0015, `P25` security hardening, `P26` health/observability, `P27` Docker deployment assets) plus early `W2` tasks merged (`P28` legal pages, `P29` e2e stabilization, `P30` OCR model research, `P31` OCR pipeline design). OCR implementation continues in `P31.1`–`P31.9`.
- **Last Accepted Task:** `P31.3` (OCR worker skeleton; PR `#37`, merged 2026-12-13) — before it `P31.2` (`#36`), `P31.1` (`#35`) and `P31` (`#32`, OCR pipeline engineering design). Earlier baselines (P23: vitest 500 / e2e 79) are recorded in the P23 §F row.
- **Active Tasks:** none at handoff (OCR resumes with `P31.4`).
- **Blocked Tasks:** none. The former blocking decision (initial migration, §E.3/§K) is resolved by ADR-0015 (sequence: SQLite first deployment, PostgreSQL before real payments).
- **Pending Reviews:** none open at handoff.
- **Next stage ID:** `P34` (OCR phases use `P31.x` sub-steps; `P33` is this handoff).

## C. HISTORICAL ROADMAP

> Only referenced evidence. Full per-stage table with evidence sources and confidence: `docs/ROADMAP_RECOVERY.md §4`.

| Stage ID | Output | Date | Confidence | Accepted via |
|---|---|---|---|---|
| `P1` | scope unrecoverable (pre-public era) | ≤2026-10-30 | LOW | — |
| `P2b` | `#1` GitHub Flow docs/hook/templates + `#2` code-quality foundation | 2026-10-30 | MEDIUM | ADR-0008, CI |
| `P3` | `#3` Vitest foundation (tag `v0.3.0-deps`) | 2026-11-01 | HIGH | ADR-0009, CI, tag |
| `P4` | `#5` CI diagnostic + `#6` ADR-0010 artifact pattern, persistent `.diag` | 2026-11-01 | MEDIUM | ADR-0010, CI |
| `P5` | verify-only gate (no merged output) | 2026-11-01 | MEDIUM | `.diag/28` |
| `P6` | `#7` rename to مُنت‌آموز / MontAmooz | 2026-11-01 | HIGH | ADR-0011, `.diag/30` |
| `P7` | `#8` integration tests for all API endpoints (+130) | 2026-11-02 | HIGH | `.diag/32` |
| `P8` | `#9` Playwright e2e (38 scenarios) + `#10` title fix | 2026-11-12 | HIGH | `.diag/34` |
| `P9` | `#11` PDF/Word attachments (ADR-0012) | 2026-11-13 | HIGH | ADR-0012, `.diag/37` |
| `P10` | `#12` auth hardening (rate limits, admin panel, password reset, session refresh) | 2026-11-14 | MEDIUM | `.diag/38-41` |
| `P11` | `#13` in-app notifications (6 events) | 2026-11-14 | MEDIUM | `.diag/41-44` |
| `P12` | `#14` Exam Builder MVP (MC, attempts, auto-grading) | 2026-11-17 | HIGH | `.diag/44-47` |
| `P13` | `#15` seed expansion + landing polish | 2026-11-17 | HIGH | `.diag/47-49` |
| `P14` | `#16` essay exams, timer, manual grading | 2026-11-19 | HIGH | `.diag/50-52` |
| `P15` | `#17` Interactive Learning MVP (TEXT/MC/NUMERIC) | 2026-11-19 | HIGH | `.diag/53-55` |
| `P16` | `#18` beta-readiness (rate-limit raise, welcome flow, admin notify, /tmp guard) | 2026-11-20 | HIGH | `.diag/56-58` |
| `P17` | `#19` Word preview, teacher analytics, discovery | 2026-11-21 | HIGH | `.diag/59-61` |
| `P18` | `#20` student learning dashboard `#/my-learning` | 2026-11-21 | HIGH | `.diag/62-64` |
| `P19` | `#21` pamphlet Q&A threads | 2026-11-21 | HIGH | `.diag/65-67` |
| `P20` | `#22` admin moderation toolkit (reports, hide, suspend, dashboard) | 2026-11-22 | HIGH | `.diag/68-70` |
| `P21` | `#23` interactive polish (FILL_BLANK, IMAGE, BRANCHING) | 2026-11-28 | HIGH | `.diag/71-73` |
| `P22` | `#24` hygiene: canonical contributor identity + CI hygiene gate (ADR-0013) | 2026-11-28 | HIGH | ADR-0013, CI, `.diag/74-75` |
| `P23` | `#25` docs reconciliation: cookie name, as-built ARCHITECTURE, CHANGELOG/version 0.3.0 + tag `v0.3.0`, ADR-0014, retired agent file archived | 2026-11-28 | HIGH | ADR-0014, CI, `.diag/76-77` |

Product-level phases (`docs/ROADMAP.md`): فاز ۱ ✅ (v0.1.0) · فاز ۲ ✅ (v0.2.0) · فاز ۳ 🚧 (substantially covered by `P12`/`P14`/`P15`/`P17`/`P18`/`P21`) · فاز ۴ 🔮 (not started). **Known conflict:** the `P4`–`P9` scopes *planned* in `docs/ROADMAP.md` were never executed under those numbers — the executed series reused the IDs with different scopes (`docs/ROADMAP_RECOVERY.md §7.1`). No "Wave" identifiers existed before 2026-12-12; the production waves `W1`–`W4` are defined in §E (new orchestration naming, not recovered history).

## D. NON-RECOVERABLE

- Stages before `P1` / any `P0`–`P2a` identifiers, and the full scope of `P1` and `P5` — artifacts destroyed by the 2026-11-01 tmpfs wipe (recorded in `.diag/26-p4-merged.txt`); possibly archived in the private legacy repo (`mont-amooz-legacy`), not inspectable from here.
- Any planned roadmap beyond `P21` — no repo-resident evidence.
- "Wave"-named plan items — zero occurrences in the repository **as of the 2026-11-28 audit**; since 2026-12-12 the Orchestrator defines production waves `W1`–`W4` in §E (new naming, not recovered history).
- The original planning conversation — only its document shadow survives (`docs/archive/2026-10-pre-reconciliation/`).

## E. PROPOSED ROADMAP

> Production-readiness plan (owner: Orchestrator). IDs are minted per ADR-0014 into §F; a wave is accepted only when every member is merged. **Anchor note (2026-12-12):** before this date, `§E.3` meant "open migration decisions" and `§E.5` "stage numbering" (referenced by ADR-0014 and the ADR-0004 note); after the rewrite those anchors resolve to `W3` and the launch gate.

Production-readiness plan (owner: Orchestrator; IDs minted per ADR-0014; a wave is not accepted until every member is merged):

1. **`W1` — production foundations (completed 2026-12-13):** `P24` production roadmap + database sequencing (ADR-0015) · `P25` security hardening (env-driven secure cookie, baseline headers) · `P26` readiness endpoint + structured logger · `P27` Docker Compose deployment assets (app + classroom + Caddy + SQLite, backup/restore).
2. **`W2` — launch readiness:** `P28` legal pages (Terms of Service, Privacy Policy, footer) + data rights (account deletion/export) · `P29` e2e stabilization (IMAGE wizard lesson-id race) · `P30` OCR → LaTeX model research + `P31` pipeline design (merged) · SQLite production hardening (WAL, busy timeout, tested backup/restore) · **SQLite beta deployment** (Docker + Caddy + backups on a VPS, after the hardening task) · dependency hygiene.
3. **`W3` — database migration:** execute PostgreSQL (ADR-0002/ADR-0015) with a real server, full suite, CI artifact rebuild (ADR-0010) and restore drill; execute-or-retire MinIO/JWT/Sentry decisions.
4. **`W4` — external services:** real payment gateway (Zarinpal, ADR-0005) with webhook flow · WebRTC (ADR-0006) · object storage · error monitoring/metrics.
5. **Launch gate (public/paid launch):** e-namad + legal review, domain/TLS, monthly restore drill, load test, real payment go-live. The SQLite beta deployment happens in `W2`; this gate is the public/paid opening after `W3`/`W4`.
6. **Product backlog (PD series):** `PD-0001` Personal Library & Live Notes (approved 2026-12-14, `docs/product/pd-0001-personal-library-live-notes.md`) feeds epic `EPIC-PL`; the docs record is `P34` in §F, implementation tasks are not minted yet.

## F. Task Registry

> Status lifecycle and rules: `DEVELOPMENT_ORCHESTRATION_PROTOCOL.md`. `Docs Updated = n/a (pre-protocol)` — the Documentation Step became mandatory with this bootstrap task. "Assigned" is intentionally the maintainer identity per the Contributor Identity Rule; no agent names are recorded.

| ID | Title | Status | Priority | Dependencies | Evidence | Acceptance Criteria (recorded) | Assigned | Related Files | Docs Updated | Updated At |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | initial public release — Phase 1+2 MVP (`b20c924`) | ACCEPTED | — | — | commit `b20c924`, CHANGELOG v0.1.0/v0.2.0 | Phase 1+2 MVP on `main` | maintainer | `src/**`, `prisma/**` | n/a (pre-protocol) | 2026-10-30 |
| P2b | GitHub Flow foundation | ACCEPTED | — | baseline | PR `#1`/`#2`, ADR-0008 | hooks+templates+0 lint/0 tsc CI | maintainer | `.githooks/`, `.github/`, `eslint.config.mjs` | n/a (pre-protocol) | 2026-10-30 |
| P3 | Vitest foundation | ACCEPTED | — | P2b | PR `#3`, tag `v0.3.0-deps`, ADR-0009 | unit+integration suite, CI test job | maintainer | `tests/`, `vitest.config.ts` | n/a (pre-protocol) | 2026-11-01 |
| P4 | CI install reliability (artifact pattern) | ACCEPTED | — | P3 | PR `#5`,`#6`, ADR-0010 | required checks stable; `.diag` persistent | maintainer | `.github/workflows/`, `.diag/` | n/a (pre-protocol) | 2026-11-01 |
| P5 | gate-only stage | ACCEPTED | — | P4 | `.diag/28-p5-verify.txt` | CI health green; no output merged | maintainer | — | n/a (pre-protocol) | 2026-11-01 |
| P6 | rename to مُنت‌آموز / MontAmooz | ACCEPTED | — | P4 | PR `#7`, ADR-0011, `.diag/30` | rename integrity (login 200/401, cookie) | maintainer | repo-wide rename | n/a (pre-protocol) | 2026-11-01 |
| P7 | API integration tests (all endpoints) | ACCEPTED | — | P6 | PR `#8`, `.diag/32` | 211 tests green; CI green | maintainer | `tests/integration/` | n/a (pre-protocol) | 2026-11-02 |
| P8 | Playwright E2E (critical flows) | ACCEPTED | — | P7 | PR `#9`,`#10`, `.diag/34` | 38 e2e scenarios; CI green | maintainer | `tests/e2e/`, `playwright.config.ts` | n/a (pre-protocol) | 2026-11-12 |
| P9 | pamphlet attachments (PDF/Word) | ACCEPTED | — | P8 | PR `#11`, ADR-0012, `.diag/37` | upload/download/preview; 243 tests | maintainer | `src/app/api/v1/attachments/`, `src/lib/server/storage.ts` | n/a (pre-protocol) | 2026-11-13 |
| P10 | auth hardening | ACCEPTED | — | P9 | PR `#12`, `.diag/38-41` | rate limits, admin panel, reset flow; schema+artifact refresh | maintainer | `src/app/api/v1/auth/`, `src/app/api/v1/admin/` | n/a (pre-protocol) | 2026-11-14 |
| P11 | notifications | ACCEPTED | — | P10 | PR `#13`, `.diag/41-44` | 6 trigger events; unread count; e2e | maintainer | `src/app/api/v1/notifications/` | n/a (pre-protocol) | 2026-11-14 |
| P12 | Exam Builder MVP | ACCEPTED | — | P11 | PR `#14`, `.diag/44-47` | teacher MC exams; attempts; auto-grade | maintainer | `src/app/api/v1/exams/` | n/a (pre-protocol) | 2026-11-17 |
| P13 | seed expansion + landing polish | ACCEPTED | — | P12 | PR `#15`, `.diag/47-49` | pamphlets|40 seed; landing polish | maintainer | `prisma/seed.ts` | n/a (pre-protocol) | 2026-11-17 |
| P14 | essay exams + timer + manual grading | ACCEPTED | — | P13 | PR `#16`, `.diag/50-52` | start/submit/grade API; timer | maintainer | `src/app/api/v1/exams/` | n/a (pre-protocol) | 2026-11-19 |
| P15 | Interactive Learning MVP | ACCEPTED | — | P14 | PR `#17`, `.diag/53-55` | TEXT/MC/NUMERIC steps; advance API | maintainer | `src/app/api/v1/interactive-lessons/` | n/a (pre-protocol) | 2026-11-19 |
| P16 | beta-readiness | ACCEPTED | — | P15 | PR `#18`, `.diag/56-58` | limits 20/10 per hour; welcome flow; /tmp guard | maintainer | auth routes, `tests/e2e/infra.ts` | n/a (pre-protocol) | 2026-11-20 |
| P17 | teacher experience (Word preview, analytics, discovery) | ACCEPTED | — | P16 | PR `#19`, `.diag/59-61` | analytics API; related pamphlets; preview | maintainer | `src/app/api/v1/users/me/analytics`, `attachments/[id]/html` | n/a (pre-protocol) | 2026-11-21 |
| P18 | student dashboard `#/my-learning` | ACCEPTED | — | P17 | PR `#20`, `.diag/62-64` | 4 summary cards; progress views | maintainer | `src/app/api/v1/users/me/dashboard` | n/a (pre-protocol) | 2026-11-21 |
| P19 | pamphlet Q&A threads | ACCEPTED | — | P18 | PR `#21`, `.diag/65-67` | single-level replies; schema+artifact refresh | maintainer | `src/app/api/v1/pamphlets/[id]/comments` | n/a (pre-protocol) | 2026-11-21 |
| P20 | admin moderation toolkit | ACCEPTED | — | P19 | PR `#22`, `.diag/68-70` | reports/hide/suspend/admin dashboard | maintainer | `src/app/api/v1/admin/`, `src/app/api/v1/reports` | n/a (pre-protocol) | 2026-11-22 |
| P21 | interactive polish (FILL_BLANK, IMAGE, BRANCHING) | ACCEPTED | — | P20 | PR `#23`, `.diag/71-73` | vitest 500 / e2e 79; checks green; artifact 2026-11-28T09:41:56Z | maintainer | `src/app/api/v1/interactive-lessons/`, `step-images/` | n/a (pre-protocol) | 2026-11-28 |
| P22 | contributor identity policy + CI hygiene gate | ACCEPTED | — | P21 (hygiene decisions §9.6) | PR `#24`, ADR-0013, `.diag/74-75` | script exit 0 over full history; CI job `hygiene` green on the PR; lint 0 / vitest 500 (no regressions); `.mailmap` display unification, no history rewrite | maintainer | `scripts/check-contributors.sh`, `.mailmap`, `.github/workflows/hygiene.yml`, `docs/adr/0013-*` | `PROJECT_STATUS.md`, `docs/TESTING.md` §4, `docs/ROADMAP_RECOVERY.md` §9, `docs/DECISIONS.md`, `AGENTS.md`, `DEVELOPMENT_ORCHESTRATION_PROTOCOL.md` | 2026-11-28 |
| P23 | documentation reconciliation + versioning formalization (stale-docs batch §E.2; numbering convention §E.5) | ACCEPTED | — | P22 (Hygiene Gate green) | PR `#25`, ADR-0014, `.diag/76-77` | cookie `ma_session` in all current-state docs (0 occurrences in ARCHITECTURE/DEVELOPMENT/CONTRIBUTING/GIT-STRATEGY/AGENTS/README/PROJECT_STATUS; the only remaining occurrences are historical records that must keep the old name — `adr/0004` body [dated note added], `adr/0011` rename note, recovery §7.3 quote [resolution note added] — plus read-only archives); ARCHITECTURE as-built (admin non-goal removed, 30 models with P9–P20 additions mapped, date 2026-11-28); CHANGELOG `0.3.0` (P7–P22) + `package.json` 0.3.0 (version only) + tag `v0.3.0` on the merge commit; ADR-0014 indexed; retired agent file archived unchanged (`AGENTS.md` sole); §I.6/§I.7 resolved; lint 0 / vitest 500 (no regressions); CI green incl. `hygiene` | maintainer | `CHANGELOG.md`, `package.json` (version only), `docs/adr/0014-stage-numbering-convention.md` (new), `docs/archive/2026-11-post-recovery/CLAUDE.md` (moved from root, content unchanged) | `PROJECT_STATUS.md`, `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md`, `docs/CONTRIBUTING.md` (scope addition), `docs/README.md`, `docs/DECISIONS.md`, `docs/adr/0004` (dated note), `docs/TESTING.md` §4.2, `docs/ROADMAP_RECOVERY.md` §7/§9.2/§9.6-4, `PROJECT_DOCUMENTATION_GUIDE.md` §1, `DEVELOPMENT_ORCHESTRATION_PROTOCOL.md` §4.2 | 2026-11-28 |
| P24 | production-readiness roadmap + database sequencing decision (ADR-0015: SQLite first deployment, PostgreSQL before real payments) | ACCEPTED | high | P23 (roadmap unblocked) | PR `#26`, ADR-0015 | §E rewritten as the production waves plan; ADR-0015 accepted + indexed (DECISIONS/README counts in sync); docs-only (lint/vitest baselines unchanged) | maintainer | `docs/adr/0015-*`, `docs/DECISIONS.md`, `docs/README.md`, `PROJECT_STATUS.md` | `PROJECT_STATUS.md`, `docs/DECISIONS.md`, `docs/README.md` | 2026-12-12 |
| P29 | e2e stabilization: IMAGE wizard spec lesson-id race (capture POST response instead of matching `#/lesson/new`) | ACCEPTED | high | P21 (known flake class) | PR `#29`; failing CI runs 2026-12-12 + trace analysis | CI `e2e` green; no product behavior change | maintainer | `tests/e2e/interactive-polish.spec.ts` | `PROJECT_STATUS.md` | 2026-12-13 |
| P25 | production security hardening (env-driven secure cookie + baseline security headers) | ACCEPTED | high | P23 | PR `#27` | `COOKIE_SECURE=true` → `Secure` cookie + HSTS; default `false` keeps HTTP dev/e2e green; set and clear cookie paths share flags; baseline headers on all routes; no CSP (follow-up); unit test for `sessionCookieOptions`; lint 0; vitest 503/504 passed — the sole failure (`seed-integrity`, 9 published exams) reproduces on pristine HEAD, so it is pre-existing and not a regression | maintainer | `src/lib/server/auth.ts`, `next.config.ts`, `.env.example`, `tests/unit/auth-cookie.test.ts` | `PROJECT_STATUS.md`, `docs/DEPLOYMENT.md` §7, `docs/TESTING.md` §1 | 2026-12-12 |
| P26 | readiness health endpoint + minimal structured logger | ACCEPTED | — | P23 | local gate: lint 0 / vitest 501 passed | GET /api/v1/health → 200 `{ ok, db, version, uptimeSec }`; DB failure → 503 `{ ok: false, db: "down" }` without internal details; JSON logger redacts password/token/secret/authorization/cookie; no auth, no rate limit | maintainer | `src/app/api/v1/health/route.ts`, `src/lib/server/logger.ts`, `tests/integration/health.test.ts` | `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`, `PROJECT_STATUS.md` (§F) | 2026-12-12 |
| P28 | legal & trust pages: شرایط استفاده + حریم خصوصی (`#/terms`, `#/privacy`) with footer links | ACCEPTED | — | P20 (suspension/moderation basis) | PR `#30` | `#/terms` and `#/privacy` render Persian RTL legal pages with draft notice + updated date (2026-12-12); footer legal links navigate; `tests/e2e/legal.spec.ts` added (e2e unverified locally — port 3000 occupied); lint/tsc clean; no new dependency | maintainer | `src/components/edu/router.ts`, `src/components/edu/footer.tsx`, `src/components/edu/terms-view.tsx`, `src/components/edu/privacy-view.tsx`, `src/app/page.tsx`, `tests/e2e/legal.spec.ts` | `PROJECT_STATUS.md`, `docs/TESTING.md` | 2026-12-13 |
| P30 | research: OCR → LaTeX model selection for Persian educational pamphlets | ACCEPTED | high | P24 (production roadmap) | PR `#31`, `docs/research/p30-ocr-latex-research.md` | evidence-based comparison + decision matrix; recommendation and fallbacks recorded; docs-only (no code/schema change) | maintainer | `docs/research/p30-ocr-latex-research.md` | `PROJECT_STATUS.md` | 2026-12-13 |
| P31 | engineering design: OCR → LaTeX draft pipeline with human confirmation | ACCEPTED | high | P30 (model research) | PR `#32`, `docs/research/p31-ocr-pipeline-design.md` | data model (`OcrJob`/`OcrPage`/`OcrDraft`), worker architecture, API surface, review UI, phasing `P31.1`–`P31.9`, ADR-0016 draft; docs-only | maintainer | `docs/research/p31-ocr-pipeline-design.md` | `PROJECT_STATUS.md` | 2026-12-13 |
| P27 | Docker deployment assets: Dockerfile, compose stack (app + classroom + Caddy), SQLite backup/restore | ACCEPTED | — | P26 (health endpoint → healthcheck `/api/v1/health`) | branch `feat/p27-deployment-assets`; static checks + deps stage verified; full image build blocked by host disk (100% full), needs a smoke test on a machine with space | multi-stage Dockerfile (`oven/bun:1`, standalone, non-root, no secrets baked); first-boot SQLite bootstrap + opt-in `SEED_DEMO`; named volumes for db/uploads/caddy; healthchecks + `restart: unless-stopped`; production Caddyfile (root dev Caddyfile untouched); guarded restore script; `bash -n` scripts; docs runbook; lint 0 | maintainer | `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `deploy/Caddyfile`, `scripts/backup-db.sh`, `scripts/restore-db.sh` | `docs/DEPLOYMENT.md` | 2026-12-13 |
| P32 | wave closeout: registry statuses ACCEPTED, §K handoff and §E plan sync after `W1` + early `W2` | ACCEPTED | high | P31 (last merged) | PR `#34`, this change | all merged rows ACCEPTED; `W1` marked MERGED; §K rewritten; §I cookie item resolved; docs-only (no code/test change) | maintainer | `PROJECT_STATUS.md` | `PROJECT_STATUS.md` | 2026-12-13 |
| P33 | OCR handoff: mark P31.1–P31.3 ACCEPTED and point the next session at P31.4 | IN_REVIEW | high | P31.3 (last merged) | PR `#38`, this change | §F statuses synced with merged PRs `#35`–`#37`; §K updated; docs-only | maintainer | `PROJECT_STATUS.md` | `PROJECT_STATUS.md` | 2026-12-13 |
| P31.1 | OCR foundation: Prisma schema (`OcrJob`/`OcrPage`/`OcrDraft`/`OcrUpload` + back-relations), shared types/constants, seed cleanup order | ACCEPTED | high | P31 (design) | `tests/integration/ocr-schema.test.ts`; design §2/§11 | additive schema (`db push`); cascade/unique/default assertions green; lint/tsc clean; `v0.3.0-deps` artifact refreshed for the generated client (ADR-0010) | maintainer | `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/ocr/`, `tests/integration/ocr-schema.test.ts` | `PROJECT_STATUS.md`, `docs/TESTING.md` | 2026-12-13 |
| P31.2 | OCR job API: create/list/get/cancel/retry/delete/source + authz + rate limits (jobs stay `QUEUED`; no worker) | ACCEPTED | high | P31.1 (schema/types) | `tests/integration/ocr-jobs-api.test.ts`; design §5 | `/api/v1/ocr/jobs` routes with author/admin read rules (admin read-only), active-job 409 `JOB_ACTIVE`, cancel/retry/delete guards (409 `DRAFT_EDITED`/`DRAFT_APPLIED`), session-authorized source streaming `private, no-store`, 10/h create limit → 429; lint/tsc clean; vitest 540 passed | maintainer | `src/app/api/v1/ocr/`, `src/lib/server/ocr-jobs.ts`, `tests/integration/ocr-jobs-api.test.ts` | `PROJECT_STATUS.md`, `docs/TESTING.md` | 2026-12-13 |
| P31.3 | OCR worker skeleton: claim/lease fencing/heartbeat/retry/sweeper/shutdown + `OcrEngine` interface + fake engine + injected `runOnce` | ACCEPTED | high | P31.2 (job API) | `tests/integration/ocr-worker.test.ts` (10 tests); design §3/§4/§11 | atomic claim (`updateMany`), fresh lease token per claim, fenced page/progress/terminal writes (`LeaseLostError` abort), per-page idempotent upsert skipping DONE pages, progress capped at 99 (assembly is P31.5), retry backoff `30s·2^(n-1)` with active-job/draft guards in one transaction, expired-lease sweeper CAS on token+lease, graceful shutdown release; lint/tsc clean; vitest 550 passed | maintainer | `src/lib/ocr/engine.ts`, `src/lib/ocr/engines/fake.ts`, `src/lib/ocr/worker/`, `tests/integration/ocr-worker.test.ts` | `PROJECT_STATUS.md`, `docs/TESTING.md` | 2026-12-13 |
| P34 | record approved product decision PD-0001 (Personal Library & Live Notes) + architecture-impact analysis + epic plan | IN_REVIEW | high | PD-0001 approval (2026-12-14) | this change | PD-0001 decision doc created (`docs/product/`); Decided/Proposed/Open table, versioning invariants V1–V8, 12-area architecture impact, `EPIC-PL` with 17 tasks + dependency graph, pending visual references, 13 open questions; indexes updated (`PRODUCT_SPEC §2.1`, `ROADMAP` pointer, `docs/README`, this row, §E pointer); docs-only (no `src/`, `tests/`, `prisma/`, `package.json` change); lint clean | maintainer | `docs/product/pd-0001-personal-library-live-notes.md`, `docs/PRODUCT_SPEC.md`, `docs/ROADMAP.md`, `docs/README.md`, `PROJECT_DOCUMENTATION_GUIDE.md`, `PROJECT_STATUS.md` | `PROJECT_STATUS.md`, `docs/PRODUCT_SPEC.md`, `docs/ROADMAP.md`, `docs/README.md`, `PROJECT_DOCUMENTATION_GUIDE.md` | 2026-12-14 |
| P35 | record the approved mobile visual language and design system (DD-0001) | IN_REVIEW | high | owner mobile visual direction (2026-12-14) | this change | DD-0001 created (`docs/design/`): dark-first seed palette, typography/spacing/radius/button/icon tokens, RTL + safe-area + accessibility rules, 4-tab navigation, Home/Library/Reader direction, approved-vs-open split; `docs/assets/mobile/README.md` created (official visual reference designated, binary pending); indexes updated (`docs/README`, `BRAND`, PD-0001 §1/§10, `PROJECT_DOCUMENTATION_GUIDE` §1, this row, §K); docs-only (no `src/`, `tests/`, `prisma/`, `package.json` change); lint clean | maintainer | `docs/design/dd-0001-minimal-dark-mobile-design-system.md`, `docs/assets/mobile/README.md`, `docs/README.md`, `docs/BRAND.md`, `docs/product/pd-0001-personal-library-live-notes.md`, `PROJECT_DOCUMENTATION_GUIDE.md`, `PROJECT_STATUS.md` | `PROJECT_STATUS.md`, `docs/README.md`, `docs/BRAND.md`, `docs/product/pd-0001-personal-library-live-notes.md`, `PROJECT_DOCUMENTATION_GUIDE.md` | 2026-12-14 |
| P31.4 | OCR input preprocessing (PDF via poppler, images via sharp, DOCX via mammoth) + HTTP engine adapter + LaTeX normalization helpers | IN_REVIEW | high | P31.3 (worker skeleton) | `tests/unit/ocr-preprocess.test.ts`, `ocr-latex.test.ts`, `ocr-http-engine.test.ts`; `tests/integration/ocr-worker.test.ts` (carry-over); design §4/§11 | `pdftoppm -png` one page at a time with pdfinfo count/cap, per-page text layer, typed poppler/PDF errors, temp-dir cleanup; sharp EXIF rotate + bounded resize + grayscale/normalize with byte/pixel caps; DOCX text pages + OMML `EQUATIONS_NOT_EXTRACTED` warning with declared/inflate ZIP-bomb caps; `HttpOcrEngine` (OCR_ENGINE_URL, bearer key, timeout/AbortSignal, response validation, retryable 5xx/429, bounded body read, markdown cap) contract-tested against a stub server; Math delimiter/unbalanced/whitespace/ZWNJ helpers (code-span safe, opener-kind pairing); carry-over: page-timeout race, page-number + markdown-cap result validation, heartbeat failure logging once per failure period; lint/tsc clean; vitest 599 passed | maintainer | `src/lib/ocr/preprocess/`, `src/lib/ocr/engines/http.ts`, `src/lib/ocr/assemble.ts`, `src/lib/ocr/worker/run.ts`, `tests/unit/ocr-*.test.ts`, `tests/fixtures/ocr/` | `PROJECT_STATUS.md`, `docs/TESTING.md` | 2026-12-13 |
| P36 | docs: embed the mobile visual reference asset + record the OCR engine hosting decision | IN_REVIEW | high | P35 (mobile design), P31 (OCR design) | this change | reference screenshot stored byte-identical at `docs/assets/mobile/montamooz-mobile-visual-reference-001.jpg` (sha256 `3f55a441588f409c36e034d0c78bd42976ae4f72cfad7f89b6447b60afa63a29`, verified with `sha256sum` against the delivered file) and embedded in DD-0001 §10, PD-0001 §10 and the asset README; OCR hosting recorded as local for now (maintainer GPU workstation), VPS later, no cloud OCR API selected (P31 design §4.1); docs-only (no `src/`, `tests/`, `prisma/`, `package.json` change); lint clean | maintainer | `docs/assets/mobile/`, `docs/design/dd-0001-minimal-dark-mobile-design-system.md`, `docs/product/pd-0001-personal-library-live-notes.md`, `docs/research/p31-ocr-pipeline-design.md`, `docs/README.md`, `PROJECT_STATUS.md` | `PROJECT_STATUS.md`, `docs/README.md`, `docs/assets/mobile/README.md`, `docs/design/dd-0001-minimal-dark-mobile-design-system.md`, `docs/product/pd-0001-personal-library-live-notes.md`, `docs/research/p31-ocr-pipeline-design.md` | 2026-12-14 |

## G. Parallel Execution Registry

| Group ID | Tasks | Agent | Branch | Worktree | Scope | Shared Contracts | Merge Status |
|---|---|---|---|---|---|---|---|
| W1 | P24 (roadmap/DB sequencing), P25 (security), P26 (health), P27 (deployment) | maintainer (Orchestrator role) | `docs/p24-db-sequencing`, `feat/p25-production-security`, `feat/p26-health-observability`, `feat/p27-deployment-assets` | `/home/mompateji/GitM0nt/open-edu-worktrees/{p24,p25,p26,p27}` | production readiness wave 1 | `COOKIE_SECURE` env contract (P25→P27) · `/api/v1/health` endpoint (P26→P27 healthcheck) · no Prisma schema change · no `package.json`/`bun.lock` change · P25 owns `.env.example`, P27 owns deployment files · merge order: P24 → P25 → P26 → P27 (each rebased before merge) | MERGED 2026-12-13 |
| (historical) | — | — | — | — | All recorded stages `P1`–`P23` ran **serially** — one branch at a time, squash-merged to protected `main` | n/a | n/a |

`W1` is the first parallel group in the project's history; each member is a separate PR with independent review before merge. Source scopes are disjoint. Shared files are documentation-only, with explicit ownership: `PROJECT_STATUS.md` (all members; Orchestrator resolves), `docs/DEPLOYMENT.md` (P25 owns §7 cookie section; P26 owns §6 health-probe line), `docs/TESTING.md` (P25 owns the unit-file count; P26 owns the integration-file count). The Orchestrator records a §7.1 exception for these doc-only overlaps: members are rebased on `main` and conflicts resolved by the Orchestrator before each merge; no shared source/test/config file exists.

## H. Important Decisions

Authoritative index: [`docs/DECISIONS.md`](docs/DECISIONS.md) → ADR files [`docs/adr/`](docs/adr/).

| ADR | Decision | Status |
|---|---|---|
| 0001 | Next.js 16 instead of FastAPI | ACCEPTED |
| 0002 | SQLite for dev, PostgreSQL for production (migration **not yet executed**) | ACCEPTED |
| 0003 | Prisma 6 as ORM | ACCEPTED |
| 0004 | HMAC cookie sessions (JWT migration **not yet executed**) | ACCEPTED |
| 0005 | mock payment gateway until e-namad (Zarinpal **not yet executed**) | ACCEPTED |
| 0006 | live classroom: chat + whiteboard, no WebRTC yet | ACCEPTED |
| 0007 | pamphlet content: Markdown in DB (superseded in part by 0012) | ACCEPTED |
| 0008 | GitHub Flow + Conventional Commits | ACCEPTED |
| 0009 | testing strategy: Vitest + Playwright | ACCEPTED |
| 0010 | CI: node_modules as release artifact (sanction egress) | ACCEPTED |
| 0011 | project rename to مُنت‌آموز / MontAmooz | ACCEPTED |
| 0012 | PDF/Word pamphlet attachments (supersedes 0007) | ACCEPTED |
| 0013 | contributor identity & web-flow policy (canonical string, web-flow allowlist, `zwork` + `.mailmap`) | ACCEPTED |
| 0014 | stage-numbering convention: continue `P23+` sequentially; planned-vs-executed divergence recorded; "migration at Pn" backreferences are historical | ACCEPTED |
| 0015 | production database sequencing: SQLite for the first deployment; PostgreSQL executes before real payments (ADR-0002 stays valid) | ACCEPTED |

> Note: ADR "migration at Pn" backreferences point at the *planned* numbering that was never executed under those IDs — see `docs/ROADMAP_RECOVERY.md §7.1`.

## I. Known Issues and Risks

1. **Hygiene gate** — **RESOLVED 2026-11-28** (`P22` / ADR-0013): canonical identity decided, web-flow pair allowlisted, `zwork <zwork@local>` accepted + `.mailmap` (display only, no history rewrite), `check-contributors.sh` exits 0 over the full history, CI job `hygiene` wired (`.github/workflows/hygiene.yml`).
2. **Cookie `secure` flag** — **RESOLVED** (`P25`, merged 2026-12-12): environment-driven via `COOKIE_SECURE` (default `false`; set `true` behind HTTPS). HSTS is emitted by the app when `COOKIE_SECURE=true` at build time and by Caddy in the production deployment (`P27`).
3. **`/tmp` exhaustion class** — test flake root cause documented in `docs/DEVELOPMENT.md` (tmpfs; check `df -h /tmp`, delete CI tarball after upload).
4. **E2E flake class** — full-run compile-race 404s on dynamic routes (e.g., `exams.spec` submit; documented in `.diag/71-p21-preflight.txt` and `tests/e2e/infra.ts:318`); solo reruns pass.
5. **CI artifact dependency** (`v0.3.0-deps` node_modules tarball, ADR-0010) — must be rebuilt after every `bun.lock`/schema change; uploads are slow on throttled egress; repo-local `.diag` bundles are the offline backup.
6. **Stale docs** — **RESOLVED 2026-11-28** (`P23`): cookie name corrected to `ma_session` in active docs (`ARCHITECTURE`, `DEVELOPMENT`, `CONTRIBUTING`; `adr/0004` dated note); ARCHITECTURE as-built (admin non-goal removed, 30 models, header date); docs/README ADR count in sync (۱۴); retired agent file archived unchanged, `AGENTS.md` sole. Per-item resolution notes: `docs/ROADMAP_RECOVERY.md §7` (items 1–8). `docs/GIT-STRATEGY.md` verified clean — no change needed.
7. **CHANGELOG/tag drift** — **RESOLVED 2026-11-28** (`P23`): `package.json` 0.3.0 = CHANGELOG `[0.3.0]` (P7–P22 condensed); release tag `v0.3.0` on the `P23` merge commit; `v0.3.0-deps` remains the artifact tag (untouched).
8. **`z-ai-web-dev-sdk` dependency present but unused** (grep over `src/`, `mini-services/`) — removal is a code change, pending human decision.
9. **Database path gotcha** — `DATABASE_URL` resolves relative to `prisma/schema.prisma` (`docs/DEVELOPMENT.md`).
10. **Legacy repo** (`mont-amooz-legacy`, private) holds pre-reconstruction history — relevant to any future history decisions.

## J. Contributor Hygiene Status — GREEN (resolved 2026-11-28)

- **Decisions recorded (ADR-0013, maintainer approval 2026-11-28):** canonical identity `Mohammadreza Montajebi <mohammad.montajebii@gmail.com>`; web-flow pair `M0nt <67793307+montajebii@users.noreply.github.com>` + `GitHub <noreply@github.com>` allowlisted as valid squash-merge artifacts; `zwork <zwork@local>` accepted as historical and unified for display via `.mailmap`. **No history rewriting performed or permitted** — SHAs, dates and author/committer data verified untouched.
- **Audit result (2026-11-28):** 45 commits scanned; all four identity classes are now allowlisted (full audit tables remain in `docs/ROADMAP_RECOVERY.md §9`). No agent/tool names in any commit message or document credit.
- **Hygiene tests:** contributor check `scripts/check-contributors.sh` — **PASS (exit 0)** over the full history (exact whole-line allowlist per ADR-0013; current output in `docs/TESTING.md §4.1`). Text hygiene unchanged: `.githooks/commit-msg` (active via `core.hooksPath=.githooks`) + `.github/workflows/commit-lint.yml` — effective; commit messages are clean.
- **CI registration:** **WIRED (2026-11-28, this task)** — `.github/workflows/hygiene.yml` job `hygiene` runs the script on every PR to `main` and every push to `main`; green on PR `#24` (3s). **Residual one-time action:** add `hygiene` to the required-checks list of `main` (Settings → Branches → Required status checks, context name `hygiene`) — the automation token has Administration read but not write, so the API update is unavailable to agents; context name confirmed from the passing check run.
- **History rewriting:** none performed; none to be performed without explicit human approval (ADR-0013 keeps `zwork` history immutable).

## K. SESSION HANDOFF

- **Last Accepted Task:** `P31.3` (2026-12-13, PR `#37`); before it `P31.2` (`#36`), `P31.1` (`#35`) and `P31` (`#32`, OCR pipeline engineering design). Wave `W1` (`P24`–`P27`) and early `W2` tasks (`P28` legal pages, `P29` e2e stabilization, `P30` OCR model research, `P31` OCR design) are merged.
- **Active Tasks:** none at handoff. OCR implementation resumes with `P31.4` (real input preprocessing + HTTP engine adapter) per `docs/research/p31-ocr-pipeline-design.md`.
- **P31.4 (IN_REVIEW, 2026-12-13):** real preprocessing (`preprocess/{pdf,images,docx}.ts`), `HttpOcrEngine` and assembly normalization helpers are implemented with unit tests; P31.3 carry-over hardening (page-timeout race, result validation, heartbeat logging) is in `worker/run.ts`; review fixes (DOCX ZIP-bomb caps, code-span-safe normalization, opener-kind delimiter pairing, bounded HTTP body read); full suite 599 passed.
- **Pending Reviews:** none besides this handoff PR `#38`.
- **Blocked:** none in code. Outstanding human/infra decisions: real OCR engine hosting (GPU vs API; `docs/research/p30-ocr-latex-research.md §5`), PostgreSQL execution before paid launch (ADR-0015), real payment/e-namad, and a Docker image smoke test on a machine with free disk (host root FS was 100% full; only the deps stage was verified) — `P27` acceptance is conditional on that smoke test.
- **Latest Verified Result:** latest recorded full-suite totals live in §F: vitest **550 passed** at `P31.3`, **540** at `P31.2`, **516** at `P31.1`; e2e green on the merged PRs (`P29` fixed the IMAGE wizard lesson-id race; the pre-existing order-dependent `seed-integrity` flake can still make a local run show one failure).
- **Important Decisions:** ADR-0001…0015 (§H). OCR direction: `docs/research/p30-ocr-latex-research.md` (model matrix) + `docs/research/p31-ocr-pipeline-design.md` (architecture; ADR-0016 draft).
- **Open Risks:** §I — items 1, 2, 6, 7 resolved; items 3–5 and 8–10 stand (e2e flake class partly mitigated, CI artifact dependency, `/tmp` hazard, unused dependency, DB path gotcha, legacy repo).
- **Docs Updated for Last Task:** YES for `P31.3` (`PROJECT_STATUS.md`, `docs/TESTING.md`); this `P33` handoff updates `PROJECT_STATUS.md` §B/§F/§K only.
- **Next Exact Action:** start `P31.4` (real input preprocessing + HTTP engine adapter; design phasing row) in a fresh worktree; independent review + green CI before merge.
- **Next Task ID:** `P34` (next top-level after this `P33` handoff; OCR phases use `P31.x`).
- **Related Files:** `docs/research/p30-ocr-latex-research.md`, `docs/research/p31-ocr-pipeline-design.md`, `prisma/schema.prisma`, `src/lib/ocr/`.
- **Product backlog:** PD-0001 (Personal Library & Live Notes) approved 2026-12-14 and recorded; epic `EPIC-PL` planned in `docs/product/pd-0001-personal-library-live-notes.md` (`P34`, §F).
- **Mobile design language:** DD-0001 (Dark First mobile design system) approved and recorded in `P35` (§F) under `docs/design/`; the visual reference image was delivered 2026-12-14 and is embedded in DD-0001 §10 (`docs/assets/mobile/`).
- **P36 (IN_REVIEW, 2026-12-14):** reference screenshot stored byte-identical (sha256 `3f55a441…` verified) and embedded in DD-0001 §10 / PD-0001 §10; OCR engine hosting recorded as local for now (maintainer GPU workstation), VPS later, no cloud OCR API selected.
