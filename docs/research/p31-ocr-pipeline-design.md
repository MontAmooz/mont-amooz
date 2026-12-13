# P31 — OCR → LaTeX draft pipeline: engineering design

> **Status:** research / design only. Nothing in this document is implemented by this task.
> **Companion research:** OCR/LaTeX model selection is `P30` (PR #31); this app-side
> architecture around those models is `P31`. This document assumes the model choice can
> still change.
> **Numbering:** `PROJECT_STATUS.md` §F still carries an older assignment for these IDs
> (P30 = SQLite hardening). The orchestrator is reconciling it to **P30 research / P31 design**
> per ADR-0014; this document follows the reconciled reading.
> **Revision:** rev 2 after the PR #32 review — CAS-based draft transitions, lease-token
> fencing, worker runtime artifact plan, single-file source model, dependency-injected worker
> tests.
> **Ground truth read for this design:** `PROJECT_STATUS.md` (§B/§K), `docs/DECISIONS.md`,
> `docs/ARCHITECTURE.md`, `docs/adr/0010-ci-install-reliability.md`,
> `docs/adr/0012-pamphlet-attachments.md`, `docs/DEPLOYMENT.md`, `prisma/schema.prisma`, and
> the attachment / merge-request / versions / rate-limit / storage / extract source tree.

خلاصهٔ فارسی: این سند معماری سمت اپلیکیشنِ خط لولهٔ «پیوست ← OCR ناهمگام ← پیش‌نویس متن و LaTeX ←
بازبینی کنارِ‌هم توسط انسان ← تأیید صریح ← ثبت نسخهٔ جدید جزوه» را تعریف می‌کند. تولید محتوا بدون
تأیید انسان منتشر نمی‌شود؛ دقت بر سرعت اولویت دارد. هیچ بخشی از این طرح در این تسک پیاده‌سازی نشده است.

---

## 0. Constraints inherited from the repository (non-negotiable for this design)

| Constraint | Source | Consequence for this feature |
|---|---|---|
| Next.js 16 App Router monolith, REST under `/api/v1`, `params: Promise<{id}>`, `ok`/`fail` helpers | `docs/ARCHITECTURE.md`, `src/lib/server/http.ts` | OCR routes follow the same shape and Persian error messages |
| Prisma 6 + **SQLite** (`db/custom.db`), **`prisma db push`**, no migrations dir | ADR-0003, `docs/ARCHITECTURE.md` | One schema PR at the start; no per-phase schema churn |
| `node_modules` is a CI release artifact | ADR-0010 | Any `prisma/schema.prisma` change forces a **`v0.3.0-deps` artifact rebuild + re-upload** |
| HMAC cookie sessions, no JWT | ADR-0004 | Authorization is `requireUser()` + ownership checks, same as every route |
| Local-disk storage, HMAC-signed 1-hour URLs, never served from `/uploads/` | ADR-0012, `src/lib/server/storage.ts` | The worker reads files through the same `storage.ts` API; previews use signed URLs |
| Markdown + KaTeX is the content format (`MarkdownViewer`) | ADR-0007/0012, `src/components/edu/markdown-viewer.tsx` | LaTeX is preserved as `$…$` / `$$…$$` inside Markdown |
| No Redis/Kafka/MinIO by design; SQLite is the only datastore; one side service today (classroom socket.io) | ADR-0012 rationale, `docs/ARCHITECTURE.md` | A worker process, not an external queue, is the natural first step |
| Every content change goes through `PamphletVersion` (append-only) | `pamphlets/[id]/versions/route.ts` | Apply = create a version; never mutate existing versions |
| Persian-first RTL UI, hash-routed SPA | `src/components/edu/router.ts`, brand docs | New routes are `Route` union members in `router.ts`; no file-based pages for views |

**Design principle throughout:** accuracy over speed. Higher DPI, optional multi-pass, visible
warnings, and an explicit human confirmation are preferred over silent auto-acceptance.

---

## 1. Scope & user stories

### 1.1 Goal

Let a pamphlet author turn an existing PDF/Word/text attachment (or photographed pages) into a
reviewable Markdown + LaTeX draft, and only after human review publish it as a new
`PamphletVersion`. The pipeline is **draft-producing**, never **publishing**.

### 1.2 User stories (v1)

| ID | As | I want | So that |
|---|---|---|---|
| US-1 | pamphlet author | to start OCR from an attachment that is already on my pamphlet and watch its progress | I know whether to wait or come back later |
| US-2 | pamphlet author | to see the original page next to the generated Markdown/LaTeX | I can judge the output without opening another tab |
| US-3 | pamphlet author | to edit the generated Markdown, accept/reject individual blocks, and page through the document | I fix errors block by block instead of rewriting everything |
| US-4 | pamphlet author | to see which pages/blocks have low confidence or conflicting formulas | my review attention goes where risk is highest |
| US-5 | pamphlet author | to explicitly confirm and apply the draft as a new version | nothing is published by accident |
| US-6 | pamphlet author | to cancel a queued/running job or delete a finished one | I can correct mistakes and keep my list clean |
| US-7 | admin | to read any job/draft for support and moderation | I can help without impersonating the author |
| US-8 (phase P31.7) | pamphlet author | to upload photos of pages directly | I don't need to build a PDF first |

### 1.3 Guardrails that are part of the product

- A draft is **private** to its author (and read-only to admins) until applied.
- Apply is a **separate, explicit** action with a confirmation dialog; there is no auto-apply,
  no "publish when done", no batch apply.
- Applying a draft that is older than the pamphlet's latest version is **blocked** (409), never
  silently applied.
- The draft can always be discarded; the source attachment and the existing versions are never
  modified by OCR.

### 1.4 Explicitly out of scope for v1

- Real-time collaborative editing of drafts (single author at a time).
- Jobs spanning multiple attachments (one job = one source document).
- Handwriting recognition guarantees (depends entirely on P30's models; quality variance is a
  documented warning, not a promise).
- Figure/diagram extraction into image assets (v1 emits a `> [تصویر]` placeholder).
- Automatic LaTeX → PDF compilation (the vision's `LaTeX→PDF` is a future ADR).
- Auto-translation, auto-summarization, or auto-tagging of extracted content.
- Multi-host/multi-worker orchestration (SQLite is single-host by ADR-0015).
- OCR of video/audio (not attachments at all).
- Mobile-native apps; the SPA must remain usable on a phone browser only.

---

## 2. Data model proposal (Prisma sketch)

### 2.1 Models

```prisma
// ===================== P31 — OCR → LaTeX draft pipeline =====================
// A job is one OCR run over one source (an existing attachment, or a direct
// image upload in a later phase). Pages are written incrementally so a retry
// skips finished pages. The draft is the human-review surface; applying it
// creates a PamphletVersion and keeps provenance by plain IDs (no FK to
// PamphletVersion, same pattern as Report.targetId).
model OcrJob {
  id                String    @id @default(cuid())
  sourceType        String    @default("ATTACHMENT") // ATTACHMENT | UPLOAD
  attachmentId      String?   // set for ATTACHMENT
  storageKey        String?   // set for UPLOAD (uploads/ocr-inputs/<uuid>.<ext>)
  pamphletId        String
  requestedById     String
  status            String    @default("QUEUED") // QUEUED | RUNNING | SUCCEEDED | FAILED | CANCELLED
  engineId          String    @default("auto")   // resolved engine (e.g. "fake", "http")
  engineVersion     String?
  attempts          Int       @default(0)
  maxAttempts       Int       @default(3)
  nextAttemptAt     DateTime  @default(now())
  leaseExpiresAt    DateTime? // worker lease; expired RUNNING → requeued by sweeper
  workerId          String?
  leaseToken        String?   // fencing token set per claim; every worker write checks it
  cancelRequestedAt DateTime? // cooperative cancel; worker stops at a page boundary
  pagesTotal        Int?
  pagesDone         Int       @default(0)
  progress          Int       @default(0) // 0..100; 99 until draft assembly commits
  errorCode         String?   // ENGINE_UNAVAILABLE | ENGINE_TIMEOUT | INVALID_SOURCE | ...
  errorMessage      String?   // human-readable, no OCR text, truncated to 500 chars
  startedAt         DateTime?
  finishedAt        DateTime?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt

  attachment  PamphletAttachment? @relation(fields: [attachmentId], references: [id], onDelete: Cascade)
  pamphlet    Pamphlet            @relation(fields: [pamphletId], references: [id], onDelete: Cascade)
  requestedBy User                @relation("RequestedOcrJobs", fields: [requestedById], references: [id], onDelete: Cascade)
  pages       OcrPage[]
  draft       OcrDraft?

  @@index([status, nextAttemptAt])
  @@index([status, leaseExpiresAt])
  @@index([attachmentId])
  @@index([pamphletId, createdAt])
  @@index([requestedById, createdAt])
}

// One row per rendered source page. Engine output is IMMUTABLE here (blocks
// stay byte-for-byte what the engine returned) so review edits never destroy
// the original evidence. status=DONE pages are skipped on retry.
model OcrPage {
  id         String   @id @default(cuid())
  jobId      String
  pageNumber Int      // 1-based
  status     String   @default("PENDING") // PENDING | DONE | FAILED
  width      Int?
  height     Int?
  dpi        Int?
  text       String?  // page plain text (search/debug)
  markdown   String?  // page Markdown+KaTeX as returned by the engine
  blocks     String?  // JSON OcrBlock[] (see §4.3) — immutable
  confidence Float?   // 0..1 page aggregate
  warnings   String?  // JSON string[] of warning codes
  engineMeta String?  // JSON { id, version, passes[], ms }
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  job OcrJob @relation(fields: [jobId], references: [id], onDelete: Cascade)

  @@unique([jobId, pageNumber])
}

// The review surface. markdown is what apply publishes; pageState keeps the
// per-block accept/reject decisions for provenance. revision is an optimistic
// concurrency token for PATCH and APPLY (expectedRevision).
model OcrDraft {
  id                  String    @id @default(cuid())
  jobId               String    @unique
  pamphletId          String
  baseVersionId       String?   // latest PamphletVersion when the job was created (no FK by design)
  baseVersionNumber   Int?
  sourceVersionId     String?   // version the attachment was attached to (warning when != base)
  markdown            String    @default("")
  pageState           String?   // JSON { [pageNumber]: { accepted: string[], rejected: string[], editedMarkdown?: string } }
  revision            Int       @default(0)
  status              String    @default("DRAFT") // DRAFT | APPLIED | DISCARDED
  partial             Boolean   @default(false)    // assembled from fewer pages than pagesTotal
  lowConfidenceCount  Int       @default(0)
  warningCount        Int       @default(0)
  editedById          String?
  appliedVersionId    String?   // provenance: the PamphletVersion created by apply
  appliedVersionNumber Int?     // denormalized for display; latest check is by version number
  approvedById        String?
  approvedAt          DateTime?
  createdAt           DateTime  @default(now())
  updatedAt           DateTime  @updatedAt

  job         OcrJob  @relation(fields: [jobId], references: [id], onDelete: Cascade)
  pamphlet    Pamphlet @relation(fields: [pamphletId], references: [id], onDelete: Cascade)
  editedBy    User?   @relation("EditedOcrDrafts", fields: [editedById], references: [id], onDelete: SetNull)
  approvedBy  User?   @relation("ApprovedOcrDrafts", fields: [approvedById], references: [id], onDelete: SetNull)

  @@index([pamphletId, createdAt])
  @@index([status])
}

// Direct-upload ownership binding (P31.7). The storage key is unguessable, but
// ownership is decided by this row, never by knowing the key. A job consumes
// uploads by setting consumedByJobId; unconsumed rows expire after 24h (file
// included by the retention sweep).
model OcrUpload {
  id              String   @id @default(cuid())
  userId          String
  storageKey      String   @unique
  fileName        String
  contentType     String
  sizeBytes       Int
  consumedByJobId String?
  createdAt       DateTime @default(now())

  user User @relation("OcrUploads", fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt])
  @@index([consumedByJobId])
}
```

Back-relations added to existing models (additive only):

```prisma
model User {
  // ...
  requestedOcrJobs  OcrJob[]  @relation("RequestedOcrJobs")
  editedOcrDrafts   OcrDraft[] @relation("EditedOcrDrafts")
  approvedOcrDrafts OcrDraft[] @relation("ApprovedOcrDrafts")
  ocrUploads        OcrUpload[] @relation("OcrUploads")
}

model Pamphlet {
  // ...
  ocrJobs   OcrJob[]
  ocrDrafts OcrDraft[]
}

model PamphletAttachment {
  // ...
  ocrJobs OcrJob[]
}
```

### 2.2 Why these shapes

- **Job / page / draft are separate rows** because their lifecycles differ: pages are written
  incrementally by the worker, the draft is edited by the human, the job is the operational unit.
  A single `OcrJob.resultJson` column would make partial retries, per-page review, and progress
  impossible without read-modify-write of one large blob.
- **`OcrPage.blocks` is immutable** and the accept/reject decisions live in
  `OcrDraft.pageState`. This keeps an audit trail of what the model produced vs. what the
  human kept, and it means re-reviewing a block never needs the engine again.
- **Plain-ID provenance** (`baseVersionId`, `appliedVersionId`) avoids adding OCR-specific
  relations to `PamphletVersion`; the version model stays independent. The IDs are validated
  against the DB at apply time.
- **`sourceType` / `storageKey` from day one** so direct image upload (P31.7) needs no schema
  change.
- **Single source file per job in v1** (one attachment, or one uploaded image). Multi-file jobs
  (a book split into several PDFs, or a set of page photos) are deferred: the migration would
  add `OcrSourceFile { id, jobId, order, attachmentId?, storageKey?, fileName, contentType,
  sizeBytes }` and replace the two job columns with `sourceFiles`; pages would get a
  `sourceFileId`. `OcrUpload` already carries upload ownership, so that migration stays additive.

### 2.3 Retention & cascade rules

| Data | Rule | Rationale |
|---|---|---|
| `OcrJob` + `OcrPage` + `OcrDraft` when the attachment is deleted | Cascade (`PamphletAttachment → OcrJob → pages/draft`). The applied `PamphletVersion` is untouched | Derived data follows its source; published content must not disappear because an attachment was deleted |
| Same when the pamphlet is deleted | Cascade via `pamphletId` (versions also cascade as today) | Consistent with `PamphletVersion` cascade |
| User deletion (future, P28) | `requestedById` cascade removes jobs; `editedById`/`approvedById` become `NULL` | Personal data removed, published versions keep their `createdById` behavior (existing `PamphletVersion.createdById` is Restrict today) |
| DISCARDED draft | Deleted with its job after **30 days** by the worker's retention sweep | No value after discard |
| DRAFT draft with no activity | Deleted after **90 days** (job + pages included) | OCR text may contain personal data; don't keep it forever |
| APPLIED draft + job row | Kept indefinitely; `blocks` JSON may be purged after 90 days, `markdown` + provenance kept | Tiny, and it answers "where did this version come from?" |
| FAILED/CANCELLED jobs | Deleted after **30 days** | Operational noise |
| Unconsumed `OcrUpload` row + its file | Deleted after **24 h** | Orphan cleanup; consumed uploads follow the job |
| Worker temp files (`/tmp/ocr-*`) | Deleted in `finally` | `/tmp` is a small tmpfs on the dev machine |

Retention runs in the worker's idle loop at most once per hour (no new cron/systemd unit needed).
It is a hard delete (no soft-delete column) because these are derived, non-published rows.
Every retention delete is scoped to exclude applied provenance: drafts are deleted only
`WHERE status != 'APPLIED'`, and a job whose draft is APPLIED is never deleted.

### 2.4 Schema change plan (ADR-0010 + `db push`)

`prisma/schema.prisma` changes require:

1. Edit the schema (models + back-relations) and run `bunx prisma format`.
2. Stop dev server / worker / any `prisma studio`, then `bun run db:push` (the script uses
   `--accept-data-loss`; the change is purely additive, so no data is lost). Mind the known
   path gotcha: `DATABASE_URL` is resolved relative to `prisma/schema.prisma`
   (`docs/DEVELOPMENT.md`).
3. `bun run db:generate` and verify with `sqlite3 db/custom.db '.tables'`.
4. Add the new tables to `prisma/seed.ts`'s delete list **in FK order**
   (`OcrDraft`, `OcrPage`, `OcrJob`, `OcrUpload` before `PamphletAttachment`/`Pamphlet`/`User`)
   or re-seeding a dirty DB will hit `P2003`.
5. **Rebuild and re-upload the `v0.3.0-deps` node_modules artifact** (ADR-0010): the generated
   Prisma client inside `node_modules` is stale otherwise and CI fails in confusing ways.
   Commands: `docs/DEVELOPMENT.md` (artifact rebuild).
6. `bun run test` + `bunx playwright test` before merge.

Because of step 5, **all OCR tables are introduced in one PR (P31.1)** and later phases never
touch the schema again.

---

## 3. Async execution architecture

### 3.1 Options compared

| Criterion | (a) In-process task in the Next server | (b) Worker process, worker stage of the app image | (c) External queue (Redis/BullMQ, Kafka) |
|---|---|---|---|
| New infrastructure | none | one Compose service (worker stage of the app image, entrypoint overridden) + shared volumes | Redis + queue library + worker + ops |
| Survives app restart / deploy | **no** — a deploy kills every running job | yes — jobs live in SQLite; worker restarts and resumes | yes |
| Long CPU/GPU work vs. request serving | competes with the web process (single Next standalone process) | isolated | isolated |
| Progress, lease, retry, idempotency | must build all of it anyway | must build all of it, but observable in one place | library provides most of it |
| SQLite write contention | hidden inside one process | explicit but bounded (WAL + busy_timeout + short writes) | still writes to SQLite from the worker |
| Fits "no Redis by design" | irrelevant | **yes** (same pattern as classroom-service) | **no** for now |
| Effort to a solid v1 | low today, high later (fragile) | medium | high |
| Future path | dead end | replace the claim loop with a real queue when Postgres/multi-host arrives | ready |

### 3.2 Recommendation: (b) dedicated worker process

Implement `mini-services/ocr-worker/index.ts` as a thin loop and put the logic in
`src/lib/ocr/worker/*` so Vitest can call `runOnce()` in-process. The worker:

- is a **separate process** deployed as a Compose service built from a worker stage of the app
  image (P27 runtime + worker bundle + `sharp` + poppler, entrypoint overridden — see §3.9),
  sharing the `app_db` and `app_uploads` volumes with the app (the classroom-service precedent:
  a side process in `mini-services/`);
- never runs inside the Next request path. Option (a) is explicitly **not implemented**, so there
  is exactly one code path in dev, test and production (dev: `bun run ocr:worker` in a second
  terminal; e2e: started by the test infra with the fake engine);
- needs no new npm dependency and no Redis. Option (c) is documented as the eventual upgrade
  when ADR-0002/0015 move the deployment to PostgreSQL and there is more than one host.

### 3.3 Job lifecycle

```
QUEUED ──claim──► RUNNING ──all pages done──► SUCCEEDED (draft created)
   ▲                  │
   │                  ├── retryable error & attempts < max ──► QUEUED (nextAttemptAt = backoff)
   │                  ├── non-retryable / attempts exhausted ─► FAILED (partial draft if pagesDone > 0)
   └──lease expired───┘
QUEUED/RUNNING ──cancel──► CANCELLED
```

Resource statuses are strings like everywhere else in this schema (no Prisma enums on SQLite).

### 3.4 Claiming (atomic without raw SQL)

```ts
// one worker wins: the UPDATE's WHERE re-checks status
const candidate = await db.ocrJob.findFirst({
  where: { status: "QUEUED", nextAttemptAt: { lte: new Date() } },
  orderBy: { nextAttemptAt: "asc" },
});
if (!candidate) return null;
const leaseToken = crypto.randomUUID();
const won = await db.ocrJob.updateMany({
  where: { id: candidate.id, status: "QUEUED" },
  data: {
    status: "RUNNING",
    workerId,
    leaseToken,                                     // fencing token for every later write
    leaseExpiresAt: new Date(Date.now() + LEASE_MS), // 90s
    attempts: { increment: 1 },
    startedAt: new Date(),
    errorCode: null,
    errorMessage: null,
  },
});
return won.count === 1 ? { jobId: candidate.id, leaseToken } : null; // lost the race → loop
```

Two workers may both read the same candidate; exactly one `updateMany` affects a row, so the
claim is safe. With `attempts` already incremented, retries are counted even if the worker dies.

**Fencing rule:** every worker write includes the token in its `where` (job updates:
`{ id, status: "RUNNING", leaseToken }`) or runs in a transaction whose first statement is such
a fenced job update (page upsert, progress, assembly, finish, release). A fenced write that
matches 0 rows means the lease was lost: throw `LeaseLostError`, abort the engine call and write
nothing else. A token is never reused across claims.

**Lease / stuck jobs:** a sweeper (same worker, each idle tick) requeues jobs whose
`leaseExpiresAt < now`. Keep it in Prisma/JS, **not** in SQLite date functions: Prisma stores
`DateTime` as integer epoch milliseconds in SQLite, so `datetime('now')` comparisons silently
never match:

```ts
const now = new Date();
const expired = await db.ocrJob.findMany({
  where: { status: "RUNNING", leaseExpiresAt: { lt: now } },
  select: { id: true, leaseToken: true, attempts: true, maxAttempts: true },
});
for (const job of expired) {
  const failed = job.attempts >= job.maxAttempts;
  await db.ocrJob.updateMany({
    // only if the lease we observed is still the current one (token + expiry)
    where: { id: job.id, status: "RUNNING", leaseToken: job.leaseToken, leaseExpiresAt: { lt: now } },
    data: failed
      ? { status: "FAILED", workerId: null, leaseToken: null, leaseExpiresAt: null,
          errorCode: "WORKER_LOST", finishedAt: now }
      : { status: "QUEUED", workerId: null, leaseToken: null, leaseExpiresAt: null,
          nextAttemptAt: new Date(now.getTime() + 30_000), errorCode: "WORKER_LOST" },
  });
}
```

The heartbeat refreshes the lease every 20 s with
`updateMany({ where: { id, status: "RUNNING", leaseToken }, data: { leaseExpiresAt } })`; if it
matches 0 rows the worker has lost its lease and aborts the current job instead of writing to it.

### 3.5 Idempotency

- **Page level:** `@@unique([jobId, pageNumber])` + `upsert`. A retried job skips `status=DONE`
  pages, so a crash after page 7 of 20 only redoes pages 8–20.
- **Draft level:** `OcrDraft.jobId @unique`; assembly is a compare-and-set
  (`updateMany where { jobId, status: "DRAFT", revision: 0 }`) inside the same transaction as
  the terminal job update, so a draft the human already edited is never overwritten.
- **Job creation:** one active job per attachment enforced in a write transaction
  (`status in (QUEUED, RUNNING)` → 409 with `activeJobId`). No client idempotency key needed in v1;
  a double-submit gets a 409 and the UI navigates to the existing job.
- **Apply:** the CAS on `(status, revision)` plus the base-version check make a double-click
  apply exactly once (the second request fails the CAS).

### 3.6 Retries, timeouts, progress

- Retryable: engine timeout/unavailable, `SQLITE_BUSY`, render transient failure. Backoff
  `30s · 2^(attempts-1)` capped at 10 min, `maxAttempts = 3`.
- Non-retryable: `INVALID_SOURCE` (corrupt/unsupported/encrypted PDF), `PAGE_LIMIT_EXCEEDED`,
  storage file missing.
- Timeouts: per page `OCR_PAGE_TIMEOUT_MS` (default 180 s) enforced with `AbortController`;
  per job wall clock `OCR_JOB_TIMEOUT_MS` (default 30 min) checked between pages.
- Progress: `pagesTotal` set after the source is opened (`pagesTotal === 0` → `INVALID_SOURCE`,
  never a division by zero); `progress = min(99, floor(pagesDone / pagesTotal · 100))`; updated
  in the same transaction as each page (one small write per page is fine; throttle to every 2 s
  if pages are fast). 100 only after draft assembly commits.

### 3.7 Graceful shutdown

`SIGINT`/`SIGTERM` → stop claiming, abort the current engine call after the page finishes (or
when the shutdown grace expires), release the lease (`QUEUED` with `nextAttemptAt = now`, or
`CANCELLED` if cancel was requested) and close the DB. The release is a fenced write
(`where { id, leaseToken }`); if it matches 0 rows the worker simply exits and the sweeper
requeues. Hard kill (`-9`) is covered by the lease sweeper. The worker's health server is closed
last. Grace period `OCR_SHUTDOWN_GRACE_MS` (30 s).

### 3.8 Concurrent writers on SQLite

The worker, the Next app and the sweeper all write. Required settings (the W2 SQLite hardening
task owns the global story; the worker must at minimum do this itself):

- `PRAGMA journal_mode=WAL` once (persistent in the DB file) and `PRAGMA synchronous=NORMAL`.
- `PRAGMA busy_timeout=5000` **per connection** — therefore run the worker with a single Prisma
  connection (`connection_limit=1` in its `DATABASE_URL`) so the pragma actually applies to the
  connection that does the writing. Verify the same for the app when WAL is enabled.
- Keep transactions short: one page write per transaction, draft assembly in one transaction,
  no engine calls inside a transaction.
- Backups must use `sqlite3 .backup` (or the Prisma equivalent), not a plain file copy, while WAL
  is active (`-wal`/`-shm` files exist). Deployment/backup docs own the procedure.

### 3.9 Worker runtime artifact (coordinate with P27)

The P27 runtime image is built for the Next standalone server and is **not** a worker runtime
as-is: it does not copy `mini-services/`, it does not install poppler, `sharp` is not traced
into the standalone output (no server code imports it yet), and its `ENTRYPOINT` ignores a
Compose `command`. P31.8 therefore needs a `worker` stage in the same Dockerfile
(`FROM runtime`):

- copy the worker entry (`mini-services/ocr-worker/`) and the `src/lib/ocr/**` modules it
  imports, or bundle them at build time (`bun build --target=bun --outfile=worker.js`) and copy
  the single output;
- copy `sharp` and the platform `@img/*` packages from the build stage into the runtime
  `node_modules` (native binaries cannot be bundled);
- `apt-get install poppler-utils` **only in the worker stage** (PDF page rendering, §4.2);
- override the entrypoint in Compose (not `command`):
  `entrypoint: ["bun", "mini-services/ocr-worker/index.ts"]`;
- share the `app_db` and `app_uploads` volumes with the app and use absolute paths that match
  P27's mount points, e.g. `DATABASE_URL=file:/data/db/custom.db`, `UPLOADS_DIR=/data/uploads`.

`storage.ts` reads `UPLOADS_DIR` **once at import time** (`const BASE = process.env.UPLOADS_DIR
?? …`), so the variable must exist in the process environment before the worker starts; it
cannot be changed at runtime. Tests must set it before importing the module (see §11.2).

---

## 4. Model-serving boundary

### 4.1 Adapter interface

Location: `src/lib/ocr/engine.ts` (types + registry), implementations in `src/lib/ocr/engines/`.
The worker only ever talks to this interface; P30's model stack is a configuration detail.

```ts
export interface OcrPageInput {
  pageNumber: number;
  image: Buffer;          // normalized PNG (sharp), metadata stripped
  mimeType: "image/png";
  width: number;
  height: number;
  dpi: number;
  textLayer?: string;     // page text layer when the PDF has one
  signal?: AbortSignal;   // page timeout
}

export type OcrBlockType =
  | "heading" | "paragraph" | "formula" | "list" | "table" | "figure" | "unknown";

export interface OcrAlternative {
  engineId: string;
  latex?: string;
  text?: string;
  confidence: number;
}

export interface OcrBlock {
  id: string;                 // stable within a page, e.g. "p3-b07"
  type: OcrBlockType;
  bbox?: { x: number; y: number; w: number; h: number }; // normalized 0..1, origin top-left
  text?: string;              // plain text, inline math already wrapped in $…$
  latex?: string;             // raw LaTeX for type=formula (no delimiters)
  markdown: string;           // the block's own Markdown fragment
  confidence: number;         // 0..1
  source?: "ocr" | "text-layer" | "ensemble";
  alternatives?: OcrAlternative[]; // populated when passes disagree
}

export interface OcrPageResult {
  pageNumber: number;
  width: number;
  height: number;
  dpi: number;
  text: string;
  markdown: string;           // full-page Markdown+KaTeX in reading order
  blocks: OcrBlock[];
  confidence: number;
  warnings: string[];         // warning codes (see §7.5)
  engine: { id: string; version: string; passes: string[]; ms?: number };
}

export interface OcrEngine {
  readonly id: string;
  readonly version: string;
  health(): Promise<{ ok: boolean; detail?: string }>;
  recognizePage(input: OcrPageInput): Promise<OcrPageResult>;
}
```

Implementations:

- `FakeOcrEngine` (tests/dev): deterministic output, env knobs `OCR_FAKE_DELAY_MS`,
  `OCR_FAKE_FAIL_PAGES`, `OCR_FAKE_LOW_CONFIDENCE_PAGES` so failure modes are testable without a
  model. **Fail closed in production:** the worker exits at startup when
  `NODE_ENV === "production"` and `OCR_ENGINE=fake`.
- `HttpOcrEngine` (real): `OCR_ENGINE_URL` (`POST /v1/recognize`, `GET /health`), optional
  `OCR_ENGINE_API_KEY` bearer token, request timeout, response-size cap. Used for both a
  self-hosted model service and a hosted API.
- `EnsembleOcrEngine` (accuracy mode): runs N engines **sequentially** (single host, avoid OOM),
  merges per block by bbox IoU + reading order, keeps the highest-confidence result and stores
  the others as `alternatives`; formula blocks whose normalized LaTeX differs get a
  `FORMULA_MISMATCH` warning. This is how multi-pass/ensembles improve accuracy without changing
  the worker or the UI: the draft just carries more warnings and alternatives.

Selection: `OCR_ENGINE=fake|http|ensemble` (default `fake` in dev/test; production must set it
explicitly). Engine id/version are stored on each page and on the job.

> **Hosting note (2026-12-14, Orchestrator):** OCR engine hosting is **local for now** on the
> maintainer's machine (GPU workstation); a **VPS deployment comes later**. No cloud OCR API is
> selected. This is a deployment decision, not a model change: the adapter interface above stays
> the same and no engine is committed by this note.

### 4.2 Input pre-processing

| Source | Path | Notes |
|---|---|---|
| PDF | render pages to PNG with **poppler `pdftoppm`** (`pdftoppm -png -r 300 -f n -l n -singlefile`, spawn with an args array, per-page temp file) | poppler is a system package in the worker image only (`apt-get install poppler-utils`); no new npm dependency. Page count via `pdfinfo` first, cap 100. Render one page at a time to bound memory. |
| PDF with a text layer | still OCR formulas, but the text layer is a second "pass" (`source: "text-layer"`) for cross-checking paragraphs | `extract.ts` already gets the text; a scanned PDF simply has none |
| DOCX/DOC | `mammoth.extractRawText` (existing `extract.ts`) | OMML equations are lost: detect `<m:oMath` in `word/document.xml` and set `EQUATIONS_NOT_EXTRACTED` warning; v1 does not render DOCX pages |
| Markdown/TXT | no OCR needed: draft is the text itself, marked `partial=false`, job succeeds immediately | still goes through review before apply |
| Images (P31.7) | `sharp` normalize | see below |

Image normalization with `sharp` (already a dependency, currently unused):

```ts
const img = sharp(buffer, { limitInputPixels: 50_000_000 }) // decompression-bomb guard
  .rotate()                       // EXIF orientation
  .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: false })
  .grayscale()
  .normalize();                   // contrast stretch
const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
```

Deskew, denoise and page-split are explicitly deferred (they need external tooling and P30 may
already handle them); `warnings` records when a page was rendered at reduced DPI.

### 4.3 Output contract & LaTeX normalization

- Per page: `text`, `markdown`, `blocks[]` (each with `bbox`, `confidence`, `source`,
  `alternatives`), `confidence`, `warnings`, `engine {id, version, passes, ms}`.
- Engines return raw LaTeX in `latex` fields (no delimiters) and Markdown fragments in
  `markdown`. The assembler normalizes `\(…\)` → `$…$`, `\[…\]` → `$$…$$`, strips
  `\documentclass`/`\begin{document}` wrappers if a model returns a full document, and escapes
  stray `$` (odd count → `UNBALANCED_MATH` warning).
- Reading order: the engine is responsible for RTL order (right-to-left columns); the assembler
  trusts block order and never sorts by bbox (engines know their layout pass better).
- Confidence: block-level 0..1 from the engine; page confidence = length-weighted mean of blocks,
  and a page is `LOW_CONFIDENCE_PAGE` if its minimum block confidence < 0.5. The draft
  `lowConfidenceCount` counts blocks < 0.7.
- All strings are stored exactly as produced (Persian characters preserved; no search
  normalization here).
- Model output is **untrusted data**: stored as text only, rendered through react-markdown
  (HTML escaped) and KaTeX (`trust: false`), and never evaluated, executed, used as a shell
  argument or as a file path.

### 4.4 Accuracy levers (why the architecture supports P30's choices)

1. **Multi-pass inside one engine** — layout → text → formula; `passes[]` records what ran.
2. **Ensemble across engines** — alternatives + mismatch warnings, never silent picking.
3. **Text-layer cross-check** for born-digital PDFs.
4. **High DPI default** (300) with a recorded fallback when memory-capped.
5. **Human review is the final pass** — low confidence is surfaced, not averaged away.

---

## 5. API surface

All routes are under `src/app/api/v1/ocr/`, use `requireUser()`/`unauthorized()` and `ok`/`fail`,
`params: Promise<{ id: string }>` for nested segments, and Persian error strings.

### 5.1 Routes

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/api/v1/ocr/jobs` | POST | author | create a job from an attachment |
| `/api/v1/ocr/jobs` | GET | author/admin | list jobs (`?pamphletId=&status=&page=&pageSize=`) |
| `/api/v1/ocr/jobs/[id]` | GET | author/admin | poll status/progress |
| `/api/v1/ocr/jobs/[id]/cancel` | POST | author | cooperative cancel |
| `/api/v1/ocr/jobs/[id]/retry` | POST | author | requeue a FAILED/CANCELLED job |
| `/api/v1/ocr/jobs/[id]` | DELETE | author | delete a terminal job (and its non-applied draft) |
| `/api/v1/ocr/jobs/[id]/source` | GET | author/admin | stream the original source inline (attachment or uploaded image) |
| `/api/v1/ocr/drafts/[id]` | GET | author/admin | draft metadata + markdown + page summaries |
| `/api/v1/ocr/drafts/[id]` | PATCH | author | edit markdown / pageState (optimistic) |
| `/api/v1/ocr/drafts/[id]/pages/[pageNumber]` | GET | author/admin | full blocks of one page |
| `/api/v1/ocr/drafts/[id]/apply` | POST | author | confirm & create `PamphletVersion` |
| `/api/v1/ocr/drafts/[id]/discard` | POST | author | discard the draft |
| `/api/v1/ocr/uploads` | POST | author | multipart direct image upload (P31.7) |

Authorization rule: the pamphlet **author** for everything mutating; **admin read-only** for GETs
(`isAdmin` bypasses the ownership filter, never the mutation checks). A `pamphletId` query on list
routes is always intersected with ownership unless admin.

### 5.2 Create job

`POST /api/v1/ocr/jobs`

```json
{ "attachmentId": "cm…" }
```

- Validate: attachment exists; its pamphlet's `authorId === user.id`; content type is one of
  `application/pdf`, `…wordprocessingml.document`, `application/msword`, `text/markdown`,
  `text/plain` (mirrors ADR-0012); source size ≤ 20 MB (already enforced at upload).
- Enforce: no active job (`QUEUED|RUNNING`) for this attachment → **409**
  `{ "error": "…", "code": "JOB_ACTIVE", "activeJobId": "…" }`; per-user active-job cap (1) → 409;
  page cap checked later by the worker (`PAGE_LIMIT_EXCEEDED`).
- Rate limit: `checkRateLimit("ocr-job:" + user.id, 10, 3600)` → **429** + `Retry-After` via
  `failRateLimit`.
- Create the `OcrDraft` row together with the job (empty markdown): snapshot
  `baseVersionId/baseVersionNumber` (latest version now) and `sourceVersionId` (the attachment's
  version) at that moment. The worker fills pages and markdown later, so the draft base always
  matches the job's creation time even if the job runs for minutes.

**201**

```json
{ "id": "cm…", "status": "QUEUED", "progress": 0, "pagesTotal": null,
  "draftId": "cm…", "createdAt": "2026-12-13T…Z" }
```

Errors: 400 `attachmentId` missing, 401, 403 not author, 404 attachment, 409 active job,
415 unsupported type, 429.

### 5.3 Poll job

`GET /api/v1/ocr/jobs/[id]` → **200**

```json
{ "id": "cm…", "status": "RUNNING", "progress": 42, "pagesDone": 5, "pagesTotal": 12,
  "engine": { "id": "http", "version": "…" },
  "error": null,
  "draftId": "cm…",
  "createdAt": "…", "startedAt": "…", "finishedAt": null,
  "cancelRequested": false }
```

`error` becomes `{ "code": "ENGINE_UNAVAILABLE", "message": "…" }` on FAILED. 404 when not found or
not visible (no existence leak). The UI polls every 2 s with backoff up to 5 s, stops on terminal.

### 5.4 Cancel / retry / delete

- `POST …/cancel` (author only; admins are read-only) → QUEUED: **200**
  `{ "status": "CANCELLED" }`; RUNNING: **202** `{ "status": "RUNNING", "cancelRequested": true }`;
  terminal: **409**.
- `POST …/retry` → FAILED/CANCELLED **and** draft `status != APPLIED` and `revision === 0`:
  **200** `{ "status": "QUEUED" }`; clears `workerId`, `leaseToken`, `leaseExpiresAt`,
  `cancelRequestedAt` and resets `attempts` to 0 (keeps `errorCode` until the next claim clears
  it). Otherwise **409** (`DRAFT_EDITED` / `DRAFT_APPLIED`) so a retry can never clobber reviewed
  edits.
- `DELETE …` → terminal and draft not APPLIED: **200** `{ "deleted": true }`; active job: **409**;
  draft APPLIED: **409** (the provenance row stays).

### 5.5 Draft

Draft reads/writes are only meaningful once the job has produced pages: `GET` always returns the
row with its `jobStatus`; `PATCH`, `apply` and `discard` return **409**
`{ "code": "DRAFT_NOT_READY" }` unless the job is `SUCCEEDED` (or `FAILED`/`CANCELLED` with a
partial draft).

`GET /api/v1/ocr/drafts/[id]` → **200**

```json
{
  "id": "cm…", "jobId": "cm…", "pamphletId": "cm…",
  "status": "DRAFT", "partial": false, "revision": 3,
  "markdown": "# فصل اول\n\nمتن…\n\n$$\\frac{a}{b}$$",
  "baseVersion": { "id": "cm…", "versionNumber": 4 },
  "sourceVersionNumber": 4,
  "lowConfidenceCount": 3, "warningCount": 2,
  "warnings": ["FORMULA_MISMATCH", "LOW_CONFIDENCE_PAGE"],
  "pages": [
    { "pageNumber": 1, "confidence": 0.83, "warnings": ["LOW_CONFIDENCE_PAGE"],
      "hasEdits": true }
  ],
  "appliedVersionId": null,
  "updatedAt": "…"
}
```

`GET …/pages/[pageNumber]` returns the immutable blocks plus the current `pageState` for that page:

```json
{ "pageNumber": 3, "confidence": 0.51, "warnings": ["FORMULA_MISMATCH"],
  "state": { "accepted": ["p3-b01"], "rejected": ["p3-b04"], "editedMarkdown": null },
  "blocks": [ { "id": "p3-b01", "type": "paragraph", "markdown": "…", "confidence": 0.81,
                "bbox": { "x": 0.1, "y": 0.2, "w": 0.8, "h": 0.05 },
                "alternatives": [ { "engineId": "http", "latex": "…", "confidence": 0.66 } ] } ] }
```

`PATCH /api/v1/ocr/drafts/[id]`

```json
{ "expectedRevision": 3,
  "markdown": "…optional full replacement…",
  "pageState": { "3": { "accepted": ["p3-b01"], "rejected": ["p3-b04"] } } }
```

- author only; the write is a single compare-and-set, never read-then-write:

  ```ts
  const cas = await db.ocrDraft.updateMany({
    where: { id, status: "DRAFT", revision: expectedRevision },
    data: {
      ...(markdown !== undefined ? { markdown } : {}),
      ...(pageState !== undefined ? { pageState } : {}), // full replacement, not a merge
      revision: { increment: 1 },
      editedById: user.id,
    },
  });
  if (cas.count === 0) return fail("…", 409);
  ```

- **409** `{ "code": "REVISION_CONFLICT", "currentRevision": 4 }` on count 0 (the row is
  re-read only to fill the error body and the response);
- `markdown` ≤ 1 MB; `pageState` validated as a JSON object keyed by existing page numbers.

### 5.6 Apply / discard

`POST /api/v1/ocr/drafts/[id]/apply`

```json
{ "expectedRevision": 4, "changeSummary": "بازسازی از پیوست PDF",
  "acknowledgedWarnings": true, "confirm": true }
```

The base version is read from the draft row; the client cannot choose it. `acknowledgedWarnings`
must be `true` when `draft.warningCount > 0` (the UI checkbox), enforced server-side.

**201** `{ "versionId": "cm…", "versionNumber": 5, "draftStatus": "APPLIED" }`

Errors: 400 (`confirm` not true, `WARNINGS_NOT_ACKNOWLEDGED`, markdown < 30 chars, summary > 200),
401, 403, 404, **409** `{ "code": "ALREADY_APPLIED" | "REVISION_CONFLICT" }`,
**409** `{ "code": "STALE_BASE", "latestVersionId": "…", "latestVersionNumber": 6 }`,
**409** `{ "code": "VERSION_CONFLICT" }` (P2002 — never retried as success),
**503** `{ "code": "DB_BUSY" }` after the bounded P2034/`SQLITE_BUSY` retry, 429.

`POST …/discard` → **200** `{ "status": "DISCARDED" }` (author, status DRAFT).

### 5.7 Direct image upload (P31.7)

`POST /api/v1/ocr/uploads` multipart: exactly one `file` (PNG/JPEG/WebP ≤ 10 MB) + `pamphletId`
(author only). Magic-byte check with `file-type` (same as attachments), stored via
`saveFile(buffer, ext, "ocr-inputs")`, and an `OcrUpload` row binds the key to the uploader.
**201** `{ "uploadId": "…", "fileName": "…", "sizeBytes": 123 }`.
Then `POST /ocr/jobs` with `{ "sourceType": "UPLOAD", "uploadId": "…", "pamphletId": "…" }`: the
server checks `upload.userId === user.id` and `consumedByJobId === null`, copies the storage key
to the job and sets `consumedByJobId`. One image per job in v1 (§2.2). Rate limit 20/h;
unconsumed uploads are swept after 24 h (§2.3). This phase is gated by open question 1.

### 5.8 Caps and limits (enforced constants)

| Limit | Value | Where |
|---|---|---|
| Source size | 20 MB (attachment) / 10 MB per image | existing validator / upload route |
| Pages per job | 100 (`OCR_MAX_PAGES`) | worker, `PAGE_LIMIT_EXCEEDED` |
| Rendered image | 50 MP (`limitInputPixels`) | preprocessing |
| Draft markdown | 1 MB | PATCH/apply |
| Page timeout / job timeout | 180 s / 30 min | worker |
| Active jobs per user | 1 | create route |
| Create / apply / upload rate | 10 / 10 / 20 per hour | `checkRateLimit` |

---

## 6. Apply semantics

### 6.1 Model

`apply` is the only action that moves OCR content into a pamphlet. Pre-checks (fast errors,
outside the transaction): actor is the pamphlet author (403), the job produced the draft
(409 `DRAFT_NOT_READY`), `confirm === true`, `acknowledgedWarnings` when warnings exist,
`markdown.trim().length >= 30`, summary ≤ 200.

The state transition is one interactive transaction; the draft CAS is the first statement:

```ts
await db.$transaction(async (tx) => {
  // (a) claim the draft: only one apply can win
  const cas = await tx.ocrDraft.updateMany({
    where: { id, status: "DRAFT", revision: expectedRevision },
    data: { status: "APPLIED", revision: { increment: 1 },
            approvedById: user.id, approvedAt: new Date() },
  });
  if (cas.count === 0) throw new ApiError("REVISION_CONFLICT", 409);

  // (b) authoritative base check INSIDE the write transaction
  const draft = await tx.ocrDraft.findUniqueOrThrow({ where: { id } });
  const latest = await tx.pamphletVersion.findFirst({
    where: { pamphletId: draft.pamphletId },
    orderBy: { versionNumber: "desc" },
    select: { id: true, versionNumber: true },
  });
  if ((latest?.versionNumber ?? 0) !== (draft.baseVersionNumber ?? -1)) {
    throw new ApiError("STALE_BASE", 409, {
      latestVersionId: latest?.id, latestVersionNumber: latest?.versionNumber,
    });
  }

  // (c) create base + 1; (d) bookkeeping in the same transaction
  const version = await tx.pamphletVersion.create({
    data: { pamphletId: draft.pamphletId, versionNumber: draft.baseVersionNumber! + 1,
            content: draft.markdown, changeSummary, createdById: user.id },
  });
  await tx.pamphlet.update({ where: { id: draft.pamphletId }, data: { updatedAt: new Date() } });
  await tx.contribution.upsert({ /* same score formula as the versions route */ });
  await tx.ocrDraft.update({
    where: { id },
    data: { appliedVersionId: version.id, appliedVersionNumber: version.versionNumber },
  });
});
```

- The CAS runs before the version check, but both are in the same transaction: a `STALE_BASE`
  throw rolls the CAS back, so the draft stays `DRAFT` (the 409 body still carries the latest
  version info).
- On SQLite the first statement is a write, so the transaction holds the single writer lock: no
  other version can be created between the re-read and the create. That is why the in-transaction
  re-read is authoritative.
- `P2002` on `@@unique([pamphletId, versionNumber])` → **409 `VERSION_CONFLICT`**, never retried
  as success (the transaction rolled back; the draft is `DRAFT` again).
- Only `P2034` (write conflict) and `SQLITE_BUSY` get a bounded retry: 2 retries with 50–200 ms
  jitter, then **503 `DB_BUSY`** with `Retry-After`.
- `PATCH` uses the same CAS shape (§5.5); the worker assembles with
  `updateMany where { jobId, status: "DRAFT", revision: 0 }` in the same transaction as the
  terminal job update (§3.5).

### 6.2 Content shape

LaTeX is preserved as Markdown+KaTeX (`$…$` inline, `$$…$$` display), exactly what
`MarkdownViewer` (remark-math + rehype-katex) renders today. Page boundaries are not encoded in
the published content by default (open question 4): the draft keeps page provenance in
`pageState`, the version stays clean prose. Raw HTML from the engine is never trusted:
react-markdown escapes HTML by default and rehype-katex runs with KaTeX's default
`trust: false`, so OCR output cannot inject markup.

### 6.3 "What if the pamphlet changed meanwhile?"

Hard block, no auto-merge, no auto-rebase:

- The apply returns 409 with the latest version number.
- The review UI shows: «جزوه از زمان ساخت پیش‌نویس تغییر کرده است (نسخهٔ ۶). برای جلوگیری از
  از‌دست‌رفتن تغییرات جدید، این پیش‌نویس قابل ثبت نیست. متن ویرایش‌شده را می‌توانید کپی کنید یا
  از پیوست دوباره پیش‌نویس بسازید.»
- The edited markdown stays copyable in the UI; a re-run of the job creates a fresh base.
- Rationale: `PamphletVersion` is a full-content snapshot (not a patch), so applying a stale
  draft would silently revert every newer edit. That is exactly the failure mode the product
  must not have.

### 6.4 No auto-publish

Nothing is written before the explicit apply call. The button opens a confirmation dialog that
shows pages count, low-confidence count, warnings, and a line diff against the base version, and
requires the `confirm: true` body flag plus `acknowledgedWarnings: true` when warnings exist
(server-enforced, 400 otherwise). After success the user is navigated to the pamphlet.

---

## 7. Review UI design

### 7.1 Routes and entry points

`src/components/edu/router.ts` additions:

```ts
| { name: "ocr" }                   // #/ocr        — my jobs list
| { name: "ocr-review"; id: string } // #/ocr/{jobId} — review (draft is 1:1 with job)
```

- Pamphlet view (author only), attachment row: button «استخراج متن و فرمول» → POST job →
  `#/ocr/{jobId}` (or navigate to the active job on 409).
- `#/ocr` lists jobs with status/progress and a link to review; also linked from the profile or
  edit view («پیش‌نویس‌های OCR من»).
- `#/ocr/{jobId}`: while QUEUED/RUNNING shows progress + cancel; when SUCCEEDED shows the review;
  when FAILED shows the error + retry; when CANCELLED shows a dead state.

Files: `src/components/edu/ocr-view.tsx` (list), `ocr-review-view.tsx` (orchestrator +
polling + apply dialog), `ocr-page-pane.tsx` (one page: original + generated + blocks),
`ocr-confidence.tsx` (badges/warnings). Reuse `MarkdownViewer`, `ContentEditor`-style textarea,
`bits.tsx` (`Spinner`, `ErrorBox`, `PageSkeleton`), `ui/resizable`, `ui/tabs`, `ui/progress`.

### 7.2 Layout

- Desktop: `ResizablePanelGroup` (already a dependency, `src/components/ui/resizable.tsx`),
  horizontal, two panels: **original** (first → right side in RTL) and **generated** (left).
- Original: PDF → `<iframe src={signedDownloadUrl}#page=N&zoom=page-width>` (existing HMAC
  download route serves inline); Word/Markdown/TXT → the existing `/html` preview with page
  navigation disabled (no page mapping); direct image → `<img>`.
- Generated: page tabs + per-page rendered Markdown (`MarkdownViewer`) and an edit mode
  (`Textarea`, `dir="rtl"`, LaTeX stays LTR). Page navigation arrows (Alt+←/→), "page N of M",
  and a page strip showing confidence color + warning icon.
- Mobile (< md): tabs «اصل» / «متن استخراج‌شده» instead of split panels.

### 7.3 Per-page review flow

1. Immutable blocks are listed under the rendered page (collapsible). Each block row: type icon,
   confidence chip, text/formula preview, accept/reject toggle.
2. Accepting/rejecting recomputes the page markdown client-side from accepted blocks (fallback:
   the engine's page markdown when no decisions exist), updates the full draft markdown, and
   autosaves `PATCH {expectedRevision, markdown, pageState}` after a 2 s debounce. A save
   indicator shows ذخیره شد / در حال ذخیره / تعارض.
3. Manual text edits mark the page `hasEdits` and disable automatic recompute for that page
   (`editedMarkdown` wins over block decisions).
4. «پذیرش همهٔ این صفحه» / «رد همه» shortcuts; whole-draft «پذیرش همه» only in the apply dialog.

### 7.4 Confidence and warning states

- Chips with text, not color alone (WCAG): «مطمئن» ≥ 0.85, «نیازمند بازبینی» 0.6–0.85,
  «کم‌اعتماد» < 0.6.
- Block backgrounds: amber < 0.7, red < 0.5, with the numeric percent in the chip.
- Formula mismatch: badge «اختلاف در فرمول» + a details popover comparing the primary LaTeX with
  each alternative (monospace, LTR, copy button).
- Page-level warnings: empty page, unbalanced math, equations lost (DOCX), reduced DPI.
- Draft banner summarizes: «۳ صفحه کم‌اعتماد · ۲ فرمول متناقض · ۱ صفحهٔ خالی».
- Apply dialog requires the «همهٔ هشدارها را بررسی کردم» checkbox when warnings exist; it sends
  `acknowledgedWarnings: true` and the server rejects the apply without it (400).

### 7.5 Warning codes

`LOW_CONFIDENCE_PAGE`, `LOW_CONFIDENCE_BLOCK`, `FORMULA_MISMATCH`, `EMPTY_PAGE`,
`UNBALANCED_MATH`, `EQUATIONS_NOT_EXTRACTED`, `TEXT_LAYER_USED`, `RENDER_FALLBACK`,
`PARTIAL_DRAFT`.

### 7.6 Accessibility / RTL notes

- Root `dir="rtl"` (app default); formula containers, LaTeX textareas and code popovers get
  `dir="ltr"` with an accessible label («فرمول LaTeX»).
- `aria-live="polite"` for job status changes; `role="progressbar"` with `aria-valuenow` while
  polling; warning banner `role="status"`.
- Every icon-only control has an `aria-label`; page navigation uses real buttons; focus stays
  visible and is never trapped in the editor.
- Keyboard: Alt+←/→ page navigation, Ctrl/Cmd+S save, `?` shortcuts help.
- Resizable handle must be keyboard operable (the shadcn primitive supports it) and labelled.
- Touch targets ≥ 44 px; the existing brand style (sharp corners, ink borders) is kept.

---

## 8. Security & privacy

- **Authorization:** every route re-checks ownership server-side (author of the pamphlet;
  admin read-only). Drafts are never public; no signed URL grants access to OCR text.
- **Source files:** pamphlet attachments are served only via the existing HMAC-signed 1-hour
  URLs (`storage.ts`); the OCR source route (`GET /ocr/jobs/[id]/source`) is session-authorized
  (author/admin) and streams inline with `Cache-Control: private, no-store` — the attachment
  download route is hardwired to `PamphletAttachment` and is not reused. Files never live under a
  static path. The worker reads via `readFile()`/`UPLOADS_DIR` (same isolation as tests).
- **Upload ownership:** an uploaded key is usable only through its `OcrUpload` row
  (`userId === caller`, not consumed); knowing a storage key grants nothing.
- **Untrusted model output:** never executed or `eval`'d, never used as a file path or shell
  argument, rendered only through react-markdown (HTML escaped) + KaTeX (`trust: false`).
- **File validation:** declared MIME + magic bytes (`file-type`), size caps, page cap before
  rendering, `sharp` pixel cap for images, `pdftoppm` spawned with an args array (no shell),
  per-page timeout + kill, output in a per-job temp dir removed in `finally`. Encrypted/corrupt
  PDFs → `INVALID_SOURCE`, no retry.
- **Engine boundary:** the engine receives rendered page images only — never the DB, never the
  original path, never user identity. HTTP adapter: timeout, response size cap, TLS URL required
  in production, API key from `OCR_ENGINE_API_KEY` env only (never in the DB or logs).
- **Secrets:** none in code/docs; `AUTH_SECRET` and engine keys come from the environment
  (`.env.example` gets placeholder entries in P31.8).
- **PII in logs:** log job/draft/page IDs, error codes and durations only. Never log recognized
  text, file names (they may contain student names) or signed URLs. The P26 logger redacts
  `token|secret|authorization|cookie` keys; OCR code additionally must not pass content into log
  fields.
- **Retention:** §2.3. Drafts are derived copies of the source and are purged on schedule;
  applied drafts keep only markdown + provenance.
- **Admin visibility:** read-only GETs, same data the author sees. No impersonation, no apply.
  If audit requirements grow, an `OcrJobEvent` table can be added later (out of scope).
- **External engine privacy:** if P30 selects a hosted API, page images (possibly containing
  student names or copyrighted textbook scans) leave the host. That needs an explicit ADR and a
  config gate (`OCR_ENGINE_ALLOW_EXTERNAL=true`), plus a note in the privacy policy (P28). Open
  question 6.

---

## 9. Failure modes & observability

### 9.1 Failure matrix

| Failure | Detection | Behavior | User sees |
|---|---|---|---|
| Engine down | `health()` fails / connect error | retry with backoff, circuit breaker pauses claiming, `ENGINE_UNAVAILABLE` after max attempts | «سرویس تبدیل در دسترس نیست؛ دوباره تلاش کنید» + retry |
| Engine timeout on a page | `AbortController` | page marked FAILED, job retried; done pages kept | partial progress, then retry |
| Partial results | job fails with `pagesDone > 0` | draft assembled with `partial=true` from done pages | banner + review of available pages |
| Corrupt/encrypted PDF | renderer throws | `INVALID_SOURCE`, no retry | clear message, no retry button |
| Page limit | count > 100 | `PAGE_LIMIT_EXCEEDED` | «حداکثر ۱۰۰ صفحه» |
| Disk full / storage error | fs error | `STORAGE_ERROR`, job failed (no retry), worker logs error | generic message |
| SQLite busy | `SQLITE_BUSY` after busy_timeout | retry the write (backoff), job requeued if persistent | unchanged |
| Job stuck (worker killed) | lease expiry sweeper | requeue only while the observed `leaseToken`/lease is unchanged; `WORKER_LOST` after max attempts | eventually FAILED + retry |
| Lease lost (slow/duplicate worker) | fenced write returns 0 | `LeaseLostError` aborts the job with no further writes; the sweeper requeues | progress continues on the new attempt |
| Cancel requested | `cancelRequestedAt` | stop at page boundary, `CANCELLED`, partial draft if pages exist | cancelled state |
| Duplicate job | active-job check | 409 with active id | navigate to the existing job |
| Quota / rate limit | `checkRateLimit` | 429 | Persian limit message |

### 9.2 Observability

- **Structured logging** via `src/lib/server/logger.ts` (P26): `ocr.job.claimed`,
  `ocr.page.done` (`{jobId, page, ms, confidence, engine}`), `ocr.job.retry`, `ocr.job.succeeded`,
  `ocr.job.failed` (`{code}`), `ocr.job.cancelled`, `ocr.job.stale_base`, `ocr.engine.unhealthy`,
  `ocr.worker.shutdown`, `ocr.worker.retention`. No content.
- **Metrics (log-based counters until W4 adds real metrics):** jobs created/succeeded/failed by
  code, pages processed, page duration, queue depth, engine errors. Later a Prometheus endpoint
  can consume the same counters.
- **Worker health:** plain `node:http` server on `OCR_WORKER_PORT` (default 3004):
  `GET /health` → 200 `{ ok: true, db: "up", engine: "up", queued: 2, running: 1, version }`,
  503 `{ ok: false, db: "down" | "engine": "down" }` without internals. Compose healthcheck uses
  it (same pattern as `classroom-service`'s `/health`).
- **Admin visibility:** the admin panel can show OCR jobs for a pamphlet (read-only GET routes),
  enough to answer «چرا تبدیل من گیر کرده؟».
- **Alerts (manual for now):** `ocr.job.failed` rate, queue depth > 10 for 30 min, lease
  expirations. W4's monitoring service can watch the log stream later.

---

## 10. Phasing into small PRs

Each phase is independently mergeable; the dependency column is the only ordering constraint.
Every phase updates its own documentation (protocol Documentation Step) but **only P31.1 touches
`prisma/schema.prisma`** (and therefore the CI artifact).

| ID | Scope | Main files | Tests | Depends on |
|---|---|---|---|---|
| **P31.1** | Schema + shared types + seed order (no API): `leaseToken`, `OcrUpload` | `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/ocr/types.ts`, `src/lib/ocr/constants.ts` | `tests/integration/ocr-schema.test.ts`: create job/page/draft/upload, cascade on attachment/pamphlet delete, unique `(jobId,pageNumber)`, upload ownership | — |
| **P31.2** | Job API (create/list/get/cancel/retry/delete/source) + authz + rate limit; jobs stay QUEUED without a worker | `src/app/api/v1/ocr/jobs/route.ts`, `…/jobs/[id]/route.ts`, `…/cancel/route.ts`, `…/retry/route.ts`, `…/source/route.ts`, `src/lib/server/ocr-jobs.ts` | `tests/integration/ocr-jobs-api.test.ts`: 401/403/404/409/429, active-job conflict, cancel author-only, retry guards, source authorization | P31.1 |
| **P31.3** | Worker skeleton: claim/lease-token fencing/heartbeat/retry/sweeper/shutdown + `OcrEngine` interface + fake engine + injected `runOnce({ db, engine, storage })` | `src/lib/ocr/engine.ts`, `src/lib/ocr/engines/fake.ts`, `src/lib/ocr/worker/{claim,run,maintenance}.ts`, `mini-services/ocr-worker/index.ts`, `package.json` script `ocr:worker`, `tests/helpers/server.ts` (expose test DB/uploads) | `tests/integration/ocr-worker.test.ts`: claim race (two claims, one wins), fencing (stale token writes 0), retry/backoff, lease expiry requeue, cancel at page boundary, graceful release | P31.2 |
| **P31.4** | Real input preprocessing + HTTP engine adapter | `src/lib/ocr/preprocess/{pdf,images,docx}.ts`, `src/lib/ocr/engines/http.ts`, `src/lib/ocr/assemble.ts` (normalization helpers), fixtures | `tests/unit/ocr-preprocess.test.ts` (sharp on a fixture PNG; poppler path skipped when unavailable), `tests/unit/ocr-latex.test.ts` (delimiter normalization, unbalanced math), contract test for `HttpOcrEngine` against a local stub server | P31.3 |
| **P31.5** | Draft assembly (CAS `revision = 0`) + review API (GET/PATCH CAS/pages/apply CAS/discard) | `src/lib/ocr/assemble.ts`, `src/lib/server/ocr-drafts.ts`, `…/ocr/drafts/[id]/route.ts`, `…/pages/[pageNumber]/route.ts`, `…/apply/route.ts`, `…/discard/route.ts` | `tests/integration/ocr-drafts-api.test.ts`: GET, revision conflict 409, apply creates version + contribution, stale base 409, double apply 409, P2002 → 409, discard | P31.3 (P31.4 for real normalization) |
| **P31.6** | Review UI (list + review view + apply dialog) | `src/components/edu/{ocr-view,ocr-review-view,ocr-page-pane,ocr-confidence}.tsx`, `router.ts`, `src/app/page.tsx` | `tests/e2e/ocr.spec.ts` (fake engine): start job → poll → review → edit → apply → new version visible | P31.5 |
| **P31.7** | Create/edit integration + direct image upload (single image, `OcrUpload`) + cancel UX (optional, open question 1) | `src/components/edu/{pamphlet-view,create-view,edit-view}.tsx`, `…/ocr/uploads/route.ts` | e2e upload path; integration upload validation (magic bytes, size, rate limit, ownership) | P31.6 |
| **P31.8** | Real engine from P30 + worker Compose service (worker image stage: copy worker, `sharp` + `@img/*`, poppler, entrypoint override, shared volumes) + health + env docs | `src/lib/ocr/engines/http.ts` config, `mini-services/ocr-worker/*`, compose/Dockerfile assets (coordinate with P27; requirements in §3.9), `.env.example`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md` | engine health integration (skipped without `OCR_ENGINE_URL`), worker `/health` test, fake-engine production guard | P31.4 (can run parallel to P31.5–P31.7) |
| **P31.9** | Evaluation harness (manual, not a required check) | `scripts/ocr-eval.ts`, `tests/ocr-eval/fixtures/` (small, licensed), `docs/research/ocr-eval-baseline.md` | self-check assertions; run manually against real engine | P31.8 |

Notes:

- P31.1 also includes the `PROJECT_STATUS.md` §F row and §K handoff per the Documentation Step
  (the orchestrator owns the actual registration).
- P31.3 must not import worker code from any route handler (keeps it out of the Next bundle);
  worker modules live outside `src/app`.
- P31.8 deployment assets overlap with P27's Docker work → coordinate ownership before starting.

---

## 11. Test strategy

### 11.1 Unit (`tests/unit/ocr-*.test.ts`)

- **Engine contract:** run every `OcrEngine` implementation through a shared behavioral test
  (returns the contract shape, respects `AbortSignal`, deterministic fake).
- **LaTeX assembly:** delimiter normalization (`\(…\)`→`$…$`, `\[…\]`→`$$…$$`), full-document
  wrapper stripping, Markdown escaping outside math, unbalanced `$` warning, block-merge order.
- **Confidence math:** page aggregate, low-confidence counting, thresholds at boundaries.
- **Page state reduction:** accepted/rejected block sets → page markdown; `editedMarkdown` wins.
- **Stale detection / revision checks:** pure functions used by the apply service.
- **Preprocess:** `sharp` normalization on a small fixture PNG (dimensions, grayscale, EXIF
  rotation); PDF rendering test `skipIf` poppler is unavailable.

### 11.2 Integration (`tests/integration/ocr-*.test.ts`)

Runs against the existing ephemeral Next server + throwaway SQLite. `tests/helpers/server.ts`
is extended to expose the throwaway DB path and uploads dir (`testDbPath`, `uploadsDir`), and the
worker is dependency-injected so tests never touch the dev DB:

- `runOnce({ db, engine, storage })` takes its dependencies: a `PrismaClient` created with
  `datasourceUrl: "file:/tmp/oeg-test-*.db"`, the fake engine, and a storage stub rooted at the
  throwaway uploads dir.
- **Never import `src/lib/db.ts` or `src/lib/server/storage.ts` before the environment is set:**
  `storage.ts` reads `UPLOADS_DIR` at import time. Either inject them (preferred) or set env first
  and use a dynamic import.
- The test setup asserts the Prisma URL matches `/tmp/oeg-test-*` before any worker write.
- Test setup runs `PRAGMA journal_mode=WAL` once on the shared throwaway DB (persistent) and sets
  `busy_timeout` on the test client; the worker's own connection is single.

Scenarios:

1. create job via HTTP → `runOnce({ db, engine: fake, storage })` → poll job via HTTP → draft GET →
   PATCH → apply → version appears on the pamphlet;
2. claim race: two concurrent `runOnce` claims → exactly one job processed;
3. fencing: a stale `leaseToken` write matches 0 rows and the worker aborts without writing;
4. lease expiry: force `leaseExpiresAt` into the past → sweeper requeues → success;
5. retry/backoff: fake engine fails page 2 once → job retried → page 1 not reprocessed;
6. cancel: set `cancelRequestedAt` mid-job → `CANCELLED` + partial draft;
7. authz matrix: 401 anonymous, 403 other teacher, admin read-only (GET 200, PATCH/cancel 403);
8. stale base: publish a version between job creation and apply → 409 `STALE_BASE`, no version
   created and the draft CAS rolled back;
9. revision conflict, double apply and P2002 mapping to 409;
10. rate limits → 429 with `Retry-After`.

### 11.3 E2E (`tests/e2e/ocr.spec.ts`)

One spec, fake engine, seeded teacher:

1. open a seeded pamphlet (author), attachment → «استخراج متن و فرمول»;
2. progress reaches 100 % (fake engine is fast), review view renders the page;
3. reject one block, edit text, save;
4. apply → confirmation dialog with warning checkbox → new version visible on the pamphlet;
5. second scenario: stale version blocks apply with the Persian message.

E2E infra (`tests/e2e/server-main.ts` / `infra.ts`) starts the worker with the fake engine pointed
at the throwaway DB and uploads dir, and stops it in teardown. Keep the spec short; the full
matrix lives in integration.

### 11.4 Fixtures

- `tests/fixtures/ocr/one-page.png` (small synthetic Persian text + one formula image),
- `tests/fixtures/ocr/two-pages.pdf` (generated once from a Markdown/HTML source, committed),
- `tests/fixtures/ocr/scan-no-text-layer.pdf` (image-only, tiny),
- never commit real textbook scans (copyright).

### 11.5 Keeping CI fast

- Fake engine is the default everywhere; real-engine tests are `skipIf` without `OCR_ENGINE_URL`.
- One e2e spec; the rest is Vitest with the in-process worker.
- No new CI job: the schema PR pays the artifact rebuild once; later PRs are normal.
- No golden-file OCR comparisons in CI (flaky by nature) — that is P31.9's manual harness.

---

## 12. ADR-0016 draft (ready to paste)

> File when accepted: `docs/adr/0016-ocr-worker-and-draft-apply.md`
> Status: **PROPOSED** (this is a draft; the maintainer accepts it and updates
> `docs/DECISIONS.md` + `docs/README.md` counts).

# ADR-0016 — OCR draft pipeline: dedicated worker process and human-confirmed draft apply

- **Status:** PROPOSED
- **Date:** 2026-12-13
- **Related:** ADR-0002, ADR-0003, ADR-0010, ADR-0012, ADR-0015

## Context

Teachers arrive with scanned PDFs and Word files. The platform already stores them as
`PamphletAttachment` (ADR-0012) and extracts searchable text best-effort, but producing
publishable Markdown + LaTeX needs an OCR/LaTeX model stack whose choice is a separate research
task (P30). Independent of the models, the application needs a place to run long, failure-prone
work, and a safe way to turn model output into a `PamphletVersion`.

Constraints: one Next.js process, Prisma 6 + SQLite (ADR-0003, ADR-0002/0015), no Redis/Kafka/
MinIO by design, local-disk storage, HMAC cookie sessions, a single side service so far
(classroom socket.io), and `prisma db push` with a CI node_modules artifact (ADR-0010).

Three options were evaluated for execution:

- In-process background work in the Next server: no isolation, lost on every deploy/restart,
  competes with requests, no durable lease.
- A separate worker process sharing SQLite: durable jobs, isolated from requests, matches the
  existing side-service deployment pattern; SQLite needs WAL + busy_timeout.
- An external queue (Redis/BullMQ): adds infrastructure the project explicitly avoids until
  PostgreSQL/multi-host.

For publication, two options were evaluated:

- Auto-apply when the job finishes: fast, but model errors reach students unreviewed.
- A reviewable draft applied only by an explicit author action: slower, but the human is the
  last pass, and the version history stays the audit trail.

## Decision

1. **Execution:** OCR runs in a dedicated worker process (`mini-services/ocr-worker`, deployed
   as a Compose service from a worker stage of the app image — entrypoint overridden, sharing
   the `app_db` and `app_uploads` volumes). Jobs are claimed atomically from `OcrJob`
   (`updateMany where status=QUEUED`) and each claim receives a fresh `leaseToken`; every
   worker write (heartbeat, page write, assembly, finish, release) is fenced by that token, and
   the sweeper requeues only when the observed token and lease are unchanged. The lease is 90 s
   with a 20 s heartbeat; retries use exponential backoff (`maxAttempts=3`); per-page upserts
   and a unique draft per job make retries idempotent. The worker writes with WAL +
   `busy_timeout` and a single Prisma connection.
2. **Apply:** OCR produces a private `OcrDraft` (immutable engine blocks + editable Markdown).
   The author reviews it and calls `POST /ocr/drafts/[id]/apply` with `confirm: true`,
   `acknowledgedWarnings` when warnings exist, and `expectedRevision` (the base version comes
   from the draft row). The transition is a compare-and-set on `(status, revision)` inside one
   interactive transaction, followed by an in-transaction re-read of the latest version; it
   creates `versionNumber = base + 1` plus the contribution in the same transaction and records
   `appliedVersionId` on the draft. `P2002` maps to 409 (never retried as success); only
   `P2034`/`SQLITE_BUSY` are retried. A newer pamphlet version than the draft's base is rejected
   with 409 `STALE_BASE`; there is no auto-merge and no auto-publish.

## Consequences

**(+)** OCR work never blocks HTTP requests; jobs survive deploy/restart; progress and failures
are observable in one place; no new infrastructure or dependency; the human is always the last
step before publication; provenance from draft to version.

**(−)** One more process to deploy/healthcheck; SQLite write contention must be managed (WAL,
busy_timeout, short transactions); the reviewer's time is the real bottleneck; the worker uses a
stage of the app image and must not import route code into its bundle.

## Migration plan

- Additive Prisma schema (4 models + back-relations) in P31.1 → `db push`, artifact rebuild per
  ADR-0010.
- Incremental phases P31.1–P31.9 (design: `docs/research/p31-ocr-pipeline-design.md`): job API →
  worker + fake engine → preprocessing/adapter → draft API → review UI → wizard integration →
  real engine → evaluation harness.
- When the deployment moves to PostgreSQL (ADR-0002/0015) and more than one host exists, the
  claim loop can be replaced by a real queue without changing the API, the draft model or the
  apply semantics.
- Revisit triggers: OCR page volume making a single worker a bottleneck; a second host;
  real-time review collaboration requested.

---

## 13. Open questions for the maintainer

1. **Direct image upload in v1?** Teachers often photograph pages. The schema supports a single
   image per job from day one, but it adds an upload route and validation work (P31.7). Or
   attachment-only first?
2. **Apply replaces or appends?** The design assumes replace (like the edit page, with a diff
   preview). Should applying an OCR draft append the extracted pages to the existing content
   instead?
3. **Admin visibility of drafts:** should admins read the full draft content (recommended, for
   support), or only job metadata?
4. **Retention:** is 90 days for unused drafts / 30 days for failed jobs acceptable, or does
   school-data policy require shorter (or longer) retention?
5. **Warning acknowledgment:** is one «همهٔ هشدارها را بررسی کردم» checkbox enough before apply,
   or must each low-confidence page be individually acknowledged?
6. **External OCR API:** if P30 selects a hosted service, is sending teacher content off-host
   acceptable (with consent and a privacy-policy note), or must the engine be self-hosted only?
