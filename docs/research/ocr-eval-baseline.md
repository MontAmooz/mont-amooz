# OCR evaluation baseline (P31.9)

Manual evaluation harness for the OCR → LaTeX pipeline:
[`scripts/ocr-eval.ts`](../scripts/ocr-eval.ts). **Not a required CI check** and
not wired into the test matrix: OCR accuracy is flaky by nature, and golden-file
comparisons belong to a manual run (design §11.5).

- Design: [`p31-ocr-pipeline-design.md`](p31-ocr-pipeline-design.md) §6, §10 (P31.9 row), §11.
- Metric definitions and thresholds: [`p30-ocr-latex-research.md`](p30-ocr-latex-research.md) §6.

## How to run

### Fake-engine self-check (plumbing only)

```bash
bun scripts/ocr-eval.ts --engine fake --fixtures tests/ocr-eval/fixtures --no-thresholds
```

This proves the harness itself works: fixtures are discovered, image pages go
through `normalizeImage`, PDF pages through `renderPdfPages`, the engine adapter
runs page by page, every metric computes a finite number, and the JSON report is
written. It measures **nothing** about OCR quality — the fake engine returns a
placeholder, so with thresholds enabled the run fails on purpose.

### Against the real engine

The harness talks to the same `OcrEngine` boundary as the worker, so any service
that satisfies the HTTP contract in `src/lib/ocr/engines/http.ts` works:

```bash
export OCR_ENGINE_URL=http://127.0.0.1:8123   # Surya 2.5 on llama.cpp CUDA (local GPU machine)
export OCR_ENGINE_API_KEY=…                   # only if the service requires it
bun scripts/ocr-eval.ts --engine http --fixtures tests/ocr-eval/fixtures --json /tmp/ocr-eval.json
```

Options: `--fixtures <dir>` (default `tests/ocr-eval/fixtures`), `--engine fake|http`
(overrides `OCR_ENGINE`), `--limit <n>`, `--json <file>`, `--no-thresholds`,
`--help`. Exit code is `0` only when the aggregate passes every applicable
threshold (or `--no-thresholds` and no fixture errored and at least one fixture
was evaluated), `1` otherwise. No database and no worker are needed: the harness
never imports `src/lib/db.ts` or `src/lib/server/storage.ts`.

### Fixture format

```
<name>.png|jpg|jpeg|webp|pdf   source page(s)
<name>.expected.md            expected Markdown + LaTeX
```

The expected file is hand-written ground truth for what the page shows. For
multi-page sources, split the reference with `<!-- page N -->` marker lines;
without markers the whole reference is compared against all pages joined. A
source without an expected file is reported as skipped, never silently ignored.

The committed set in [`tests/ocr-eval/fixtures/`](../tests/ocr-eval/fixtures/) is
deliberately tiny and synthetic (provenance and licenses in its README). It is a
plumbing set, not a golden set: the research plan calls for 30–50 pamphlets,
300+ pages, stratified by subject/format/quality with double annotation
(P30 §6.1). Add real, rights-cleared pamphlet pages before drawing accuracy
conclusions.

## Metrics implemented

| Metric | Definition | Notes / limits |
|---|---|---|
| Text CER / WER | Levenshtein over normalized characters / words, divided by reference length | Persian normalization applied to **both** sides: Arabic yeh/kaf → Persian, alef variants (أ/إ/آ → ا) and ة → ه, Persian + Arabic-Indic digits → ASCII, ZWNJ/ZWJ folded to a word boundary (space), tatweel and harakat removed, whitespace collapsed. Folding آ → ا drops the hamza (a diacritic-aware CER is not implemented); it is symmetric so it never favors a model. Markdown structure and math spans are stripped first. An empty reference scores 1 when anything was output. |
| Formula similarity | 1 − normalized edit distance over LaTeX token sequences, averaged over formulas | Tokens make `\frac ab` ≡ `\frac{a}{b}`; `\frac`/`\dfrac`/`\tfrac`, `\left`/`\right` and spacing commands are canonicalized. Missing formulas score 0, extra formulas count as errors. This is the research doc's **secondary** metric: **CDM is not implemented** (it needs a model), so the 0.90 threshold is a proxy, not a CDM result. |
| Formula structural gate | Balanced braces, matching `\left`/`\right`, LIFO-matched `\begin`/`\end` environments | Offline stand-in for the KaTeX compile-rate gate (≥ 98 %). An unbalanced formula gets no partial credit. The rate's denominator is `max(expected, actual)` formulas, so a missing or an extra formula lowers it too. It does not check unknown macros or that KaTeX actually renders. |
| Table TEDS-lite | Mean cell similarity at the same grid position over parsed pipe tables, missing cells 0 | Approximates TEDS: no row/column spans, no table tree, no HTML tables. Only Markdown pipe tables outside fenced code blocks are parsed; other table markup is reported as n/a. |
| Hallucination proxy | Share of output words that never appear in the page's **source text layer** | Only for pages with a text layer (image-only scans are n/a). The OCR output is compared against the layer, never against its own text. Word-set membership, not proof: a real engine may legitimately reorder or correct the layer. |
| Latency | Engine call duration per page; p50/p95 across pages | Preprocessing time is included in the fixture total, not in the per-page engine latency. |
| Confidence | Engine page confidence: mean, min and count of pages < 0.5 | Aggregated over pages; no threshold from the research doc. |

## What the self-check proves

`tests/unit/ocr-eval.test.ts` (30 tests) covers:

- metric functions on known inputs: perfect match = 0 error, one substituted
  character = 1/len, ZWNJ/digit/yeh/alef normalization (ZWNJ folds to a word
  boundary), empty-reference convention;
- LaTeX canonicalization (brace groups, `\frac` spellings, `\left`/`\right`),
  unbalanced-brace penalty, nested/unclosed environment detection,
  missing/extra formula scoring;
- table parsing/scoring (fenced code ignored), hallucination proxy, percentiles,
  expected-page markers;
- the hallucination proxy against a stub engine that invents a word on a page
  with a text layer (the regression that the OCR output is never used as the
  "source");
- the harness end-to-end with the fake engine on the committed fixtures, the
  JSON report shape, threshold gating (fake → exit 1; `--no-thresholds` → exit 0),
  and argument validation.

It does **not** prove any recognition quality and does not exercise the HTTP
engine against a real model service.

## Acceptance thresholds (proposal)

From P30 §6.3. The last column is intentionally empty until the first real run:

| Case | Threshold | First real run |
|---|---|---|
| Digital PDF text layer (after normalization) | CER ≤ 0.5 %, numbers 100 % preserved | CER 0.0 %, WER 0.0 % on `sample.pdf` (1-page digital PDF with text layer, 38 ref chars) ✓; no numbers in fixture |
| Scanned printed Persian | CER ≤ 3 %, WER ≤ 10 % | CER 0.0 %, WER 0.0 % on `persian-text.png` (18 ref chars, synthetic image) ✓ |
| Handwriting | CER ≤ 10 %, mandatory human review | not run (no handwriting fixture) |
| Formula | CDM ≥ 0.90 printed / ≥ 0.80 handwritten; compile rate ≥ 98 % | edit similarity 100 % on `persian-text.png` (1 formula) ✓; `sample.pdf` has 0 formulas (n/a); structural rate 100 % (1/1 balanced) ✓ (harness reports edit similarity + structural rate, not CDM) |
| Table | TEDS ≥ 0.85 | n/a (no parseable table fixture) |
| Hallucination proxy | ≤ 5 % (project-chosen, not in the research doc) | 0.0 % on `sample.pdf` (has text layer) ✓ |

The harness applies the scanned-printed text rows (3 % / 10 %), formula
similarity 0.90, structural rate 0.98, table 0.85 and hallucination 0.05 to the
aggregate by default. It does not know a fixture's case class, so the stricter
text-layer numbers are a reviewer judgement; per-fixture metrics are printed
for that.

## First real run

**Date:** 2026-12-19
**Engine:** Surya 2.5 via llama.cpp CUDA (RTX 3050 4 GB), exposed as HTTP `POST /v1/recognize` + `GET /health` on `http://127.0.0.1:8123`; harness engine id `http`, version `http-1`.
**Fixture set:** `tests/ocr-eval/fixtures/` — `persian-text.png` (synthetic image, 1 page) and `sample.pdf` (1-page digital PDF with text layer). 2 fixtures, 2 pages, 0 skipped, 0 errors.
**Aggregate metrics:**
- text: CER 0.0 %, WER 0.0 %
- formula: edit similarity 50.0 % aggregate (= 100 % on persian-text; sample.pdf has 0 expected/0 found), structural rate 100 % (1/1 balanced)
- table: n/a
- hallucination proxy: 0.0 %
- confidence: mean 0.93, min 0.92, low pages (< 0.5) = 0
- latency: p50 3475 ms, p95 5057 ms, total ~17.1 s
**Per-fixture:**
- `persian-text.png`: confidence 0.92, latency 3475 ms, CER 0.0 %, WER 0.0 %, formula similarity 100 % (1/1)
- `sample.pdf`: confidence 0.94, latency 5057 ms, CER 0.0 %, WER 0.0 %, hallucination 0.0 %, text layer present
**Failed thresholds:** none applicable (all applicable gates passed; handwriting/table not run).
**Review decision:** baseline recorded; the committed fixture set is a plumbing set (synthetic, project-authored), so these numbers validate the pipeline end-to-end against the real engine but are not a quality golden set. Per P30 §6.1, a 30–50 pamphlet / 300+ page stratified set with double annotation is needed before drawing accuracy conclusions.
