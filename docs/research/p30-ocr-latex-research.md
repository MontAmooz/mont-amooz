# P30 — OCR → LaTeX for Persian Educational Pamphlets

> Research report · 2026-12-13 · branch `docs/p30-ocr-research`
>
> Scope: best available models for converting pamphlet files (PDF, Word, images, scans, handwriting) into accurate Persian text and LaTeX (math, tables, diagrams, charts), with deployment in Iran in mind (sanctions, GPU cost, self-hosting). Model names, benchmarks and citations are kept in English.
>
> Evidence rule: every benchmark number below comes from the linked source. Where no public Persian-specific evidence exists, the entry says **UNVERIFIED** instead of guessing.

---

## خلاصهٔ اجرایی (Persian executive summary)

- **هیچ مدل عمومی‌ای با شواهد منتشرشده، هم‌زمان فارسی و فرمول ریاضی را با دقت بالا پوشش نمی‌دهد.** بهترین اعداد عمومی فارسی که در این بررسی پیدا شد: Tesseract با دقت کلی **۸۴٫۴۱٪** و EasyOCR با **۷۳٫۲۸٪** روی IDPL-PFOD، و Surya 2.5 با نرخ عبور **۶۷٫۹٪** در آزمون چندزبانهٔ داخلی خودش.
- **برای تبدیل ساختاری (چیدمان، جدول، فرمول)** مدل‌های VLM سندمحور جلوترند: PaddleOCR-VL، dots.mocr، MinerU و Surya در OmniDocBench و olmOCR-bench. اما این بنچمارک‌ها انگلیسی/چینی‌اند و **هیچ عددی برای فارسی گزارش نکرده‌اند**.
- **توصیهٔ اصلی:** خط لولهٔ ترکیبی PaddleOCR-VL-1.5 (متن/جدول/فرمول، ۰٫۹B، Apache-2.0) + Surya 2.5 (چیدمان و ترتیب خواندن RTL) + Qwen3-VL-8B (داور و پشتیبان برای فرمول/نمودار/صفحه‌های سخت) + UniMERNet (برش فرمول) + **بازبینی انسانی اجباری** پیش از انتشار.
- **گزینهٔ دوم:** Qwen3-VL-8B به‌تنهایی به‌عنوان موتور اصلی ادراک.
- **گزینهٔ سبک:** Tesseract fas + pix2tex روی CPU (بدون GPU) یا Surya 2.5 تنها (۶۸۹M پارامتر).
- **تصمیم نهایی باید پس از ساخت «مجموعهٔ طلایی فارسی» گرفته شود**؛ جدول تصمیم این گزارش برآورد کارشناسی است، نه اندازه‌گیری.

---

## 0. Recommendation at a glance

| | Primary | Runner-up | Lightweight |
|---|---|---|---|
| Document engine | **PaddleOCR-VL-1.5** (0.9B, Apache-2.0) for text/tables/formulas | **Qwen3-VL-8B-Instruct** end-to-end | **Surya 2.5** (689M) |
| Layout / reading order | Surya 2.5 layout | PaddleOCR PP-DocLayout | Tesseract page segmentation |
| Formula crops | **UniMERNet**, Qwen3-VL fallback | Texify + pix2tex | pix2tex |
| Tables | Surya table_rec / PaddleOCR table module | MinerU table module | Tesseract TSV + manual |
| Charts / diagrams | dots.mocr-svg → data table, then template TikZ | DePlot / ChartGemma → data table | human transcription |
| Human review | Mandatory for every page | Mandatory | Mandatory |
| Approx. GPU | 1× 24 GB (L4/4090/A10) | 1× 24 GB | CPU or 8 GB |

The decision matrix (§8) explains the scores.

---

## 1. Persian text OCR (printed, scanned, handwriting)

### 1.1 What makes Persian OCR hard

Persian uses the Perso-Arabic script: obligatory cursive joining, context-dependent glyph shapes (up to four positional forms), dots and diacritics, ligatures, and two dominant calligraphic traditions (Naskh for print, Nastaliq for literary text). These are documented in the Persian Pixel paper ([arXiv:2607.20385](https://arxiv.org/abs/2607.20385)) and the IDPL-PFOD2 paper ([arXiv:2312.01177](https://arxiv.org/abs/2312.01177)). A production pipeline must also normalize:

- Arabic vs Persian codepoints: `ي` U+064A → `ی` U+06CC, `ك` U+0643 → `ک` U+06A9;
- ZWNJ (`‌` U+200C) and the zero-width joiner;
- Persian digits `۰-۹` vs Arabic-Indic `٠-٩` vs Latin digits;
- optional diacritics (harakat) and tatweel (kashida);
- RTL logical order vs the visual order that some PDF text layers expose.

These normalizations are cheap to implement in the app and should be applied for **evaluation** (with the original preserved for display).

### 1.2 Candidate summary

| Engine | License | Self-host | Weights | Hardware | Persian evidence | Notes |
|---|---|---|---|---|---|---|
| **Tesseract 5** (fas) | Apache-2.0 ([repo](https://github.com/tesseract-ocr/tesseract)) | ✅ | `fas.traineddata` in [tessdata_best](https://github.com/tesseract-ocr/tessdata_best) | CPU | **84.41%** overall accuracy on IDPL-PFOD, **67.17%** on textured backgrounds ([Hosseini et al. 2025](https://doi.org/10.30511/pcdp.2025.2052926.1018)) | Mature, fast, no layout understanding; output order/post-processing needs work |
| **EasyOCR** (fa) | Apache-2.0 ([repo](https://github.com/JaidedAI/EasyOCR)) | ✅ | auto-download | CPU/GPU | **73.28%** on IDPL-PFOD ([same paper](https://doi.org/10.30511/pcdp.2025.2052926.1018)) | Handwriting not supported (README roadmap) |
| **PaddleOCR / PaddleOCR-VL** | Apache-2.0 ([repo](https://github.com/PaddlePaddle/PaddleOCR), [model card](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.5)) | ✅ | HF / ModelScope | CPU–GPU; 0.9B VLM | Persian is explicitly listed in PP-OCRv5 multilingual coverage ("Arabic, Persian, Uyghur, Urdu, Pashto, Kurdish, Sindhi, Balochi, English") ([docs](https://www.paddleocr.ai/latest/en/version3.x/algorithm/PP-OCRv5/PP-OCRv5_multi_languages.html)); Arabic rec dataset only 2,676 images; **no Persian CER published** | PaddleOCR-VL-1.5: 94.5% OmniDocBench; VL-1.8: 97.44% on OmniDocBench v1.6 and 91.02% MDPBench ([README](https://github.com/PaddlePaddle/PaddleOCR)) |
| **Surya 2.5** | code Apache-2.0; weights modified OpenRAIL-M (free under $5M revenue) ([repo](https://github.com/datalab-to/surya)) | ✅ | HF | 689M VLM via vLLM/llama.cpp | **Persian 67.9%** pass rate (Surya 2.5) and 63.8% (Surya 2) on its 91-language internal benchmark; olmOCR-bench 83.7; OmniParseBench 85.9 | Outputs HTML with tables and inline KaTeX math; layout labels include Equation, Table, Diagram |
| **dots.mocr** (prev. dots.ocr 1.5) | MIT weights ([model card](https://huggingface.co/rednote-hilab/dots.mocr)) | ✅ | HF | 3B VLM, vLLM | Multilingual document parsing; olmOCR-bench 83.9; OmniDocBench v1.5 TextEdit 0.031 ([README](https://github.com/studio-dots-ai/dots.ocr)) | No Persian-specific number; chart→SVG (UniSVG high-level 0.923; ChartMimic 0.772) |
| **MinerU 4.x** | Apache-2.0 + additional terms ([LICENSE](https://raw.githubusercontent.com/opendatalab/MinerU/master/LICENSE.md)) | ✅ | HF | 8 GB+ VRAM with vLLM; CPU works | No Persian number; OmniDocBench TextEdit 0.047 (MinerU 2.5) and olmOCR-bench 75.2 (2.5.4) as tabulated in the [dots.mocr README](https://github.com/studio-dots-ai/dots.ocr) | Handles PDF/DOCX/PPTX/XLSX/EPUB; strong pipeline; additional commercial terms above 100M MAU or $20M monthly revenue, attribution for online services |
| **olmOCR 0.4** | Apache-2.0 code and weights ([repo](https://github.com/allenai/olmocr), [model](https://huggingface.co/allenai/olmOCR-7B-0725)) | ✅ | HF | 7B, 24 GB GPU | olmOCR-bench 82.4 ([dots.mocr README table](https://github.com/studio-dots-ai/dots.ocr)); English-centric, **no Persian evidence** | Not recommended for Persian; useful as an English benchmark reference |
| **Docling** | MIT code ([repo](https://github.com/docling-project/docling)); models CDLA-Permissive-2.0 / Apache-2.0 ([models](https://huggingface.co/ds4sd/docling-models)) | ✅ | HF | CPU/GPU | No Persian number; OCR quality depends on backend (Tesseract/EasyOCR/RapidOCR) | Good document model, table structure (TableFormer), chart→table/code; not a Persian OCR engine by itself |
| **GOT-OCR2** | code Apache-2.0, **data CC BY-NC 4.0** ([repo](https://github.com/Ucas-HaoranWei/GOT-OCR2.0)) | ⚠️ | HF | 580M | Chinese/English focus; no Persian evidence | Non-commercial data license → check before product use |
| **Qwen3-VL** (2B/4B/8B/32B/235B-A22B) | Apache-2.0 ([repo](https://github.com/QwenLM/Qwen3-VL), [8B card](https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct)) | ✅ | HF | 8B ≈ 16 GB BF16 weights + KV cache → 24 GB GPU practical | OCR in **32 languages** (up from 10); no Persian-specific number published; no Persian mention in the [tech report](https://arxiv.org/abs/2511.21631) | Strong math/STEM, grounding, tables; community Persian fine-tunes exist (§1.4) |
| **InternVL 3.x/3.5** | MIT ([repo](https://github.com/OpenGVLab/InternVL)) | ✅ | HF | 1B–78B | No Persian evidence | English/Chinese-centric OCR; not a first choice for Persian |
| **Baidu / Google / Azure Document AI** | proprietary | ❌ | API only | cloud | Persian coverage per product must be checked; **no Persian-specific public benchmark reviewed** | Foreign cloud + sanctions + data residency make them unsuitable as the primary engine |
| **Gemini / GPT-4o-class APIs** | proprietary | ❌ | API only | cloud | Strong general VLMs; Gemini 3 Pro leads the Elo table in the [dots.mocr README](https://github.com/studio-dots-ai/dots.ocr); **no Persian-specific number reviewed** | Access from Iran is the blocker; data leaves the premises |

### 1.3 Reading the evidence

- The **only comparable Persian OCR numbers** found are on IDPL-PFOD: Tesseract 84.41% vs EasyOCR 73.28% ([DOI 10.30511/pcdp.2025.2052926.1018](https://doi.org/10.30511/pcdp.2025.2052926.1018)). IDPL-PFOD is printed synthetic Persian, so these numbers are an optimistic ceiling for real scans.
- **IDPL-PFOD2** (2,003,541 images) reports CRNN 78.49% accuracy / 97.72% normalized edit distance and ViT 81.32% / 98.74% ([arXiv:2312.01177](https://arxiv.org/abs/2312.01177)) — i.e. even a large Persian training set leaves ~20% exact-match errors for compact recognizers.
- **Surya is the only general document VLM that publishes a Persian number**, and 67.9% pass rate is mediocre compared with English (90.3%) in the same table ([Surya README](https://github.com/datalab-to/surya)).
- **No public Persian CER exists for PaddleOCR-VL, dots.mocr, MinerU, Qwen3-VL, InternVL, olmOCR or Docling.** Any claim that one of them "works for Persian" is a hypothesis until we measure it on the golden set (§6).
- Handwriting is the weakest case: Persian Pixel explicitly excludes handwriting ([arXiv:2607.20385](https://arxiv.org/abs/2607.20385)), EasyOCR does not support it, and dots.mocr/MinerU report handwritten-content parsing only qualitatively. Arabic-script HTR research exists (e.g. [ATHAAR](https://arxiv.org/abs/2611.08091), [Latin vs Arabic-script HTR gap analysis](https://arxiv.org/abs/2606.18884), [ArEssays](https://arxiv.org/abs/2611.32211)) but it is manuscript-oriented and needs fine-tuning. **Treat handwriting as human-review-only in v1.**

### 1.4 Iranian / regional options

These are the most relevant domestic artifacts found on Hugging Face ([HF API](https://huggingface.co/api/models)):

| Artifact | License | Claim / evidence |
|---|---|---|
| [`hezarai/trocr-base-fa-v2`](https://huggingface.co/hezarai/trocr-base-fa-v2) | not declared on card | Persian TrOCR; v1 described as a preview; **no metrics published** |
| [`WeightedAI/Persian_OCR`](https://huggingface.co/WeightedAI/Persian_OCR) | Apache-2.0 | ~600k synthetic images, 49 fonts, **96% sequence accuracy on its own synthetic test set**; not peer-reviewed |
| [`mohajesmaeili/Qwen3-VL-2B-Persian-Arabic-Ocr-v1.0`](https://huggingface.co/mohajesmaeili/Qwen3-VL-2B-Persian-Arabic-Ocr-v1.0) | Apache-2.0 | Qwen3-VL-2B fine-tuned on **56k real Persian text-line images**; **no benchmark numbers published** |
| [`ParsAiGroup/deepseek_ocr_hezar4k_persian`](https://huggingface.co/ParsAiGroup/deepseek_ocr_hezar4k_persian) | not verified | DeepSeek-OCR Persian fine-tune; no metrics |
| [`hezarai/parsynth-ocr-4m`](https://huggingface.co/datasets/hezarai/parsynth-ocr-4m) | not verified | 1M–10M synthetic Persian OCR samples; useful for fine-tuning, must be license-checked |

**Vira / ParsOCR:** no public model card, paper, API documentation or benchmark for a product under these names could be verified in this research pass. **UNVERIFIED.** If a domestic vendor is evaluated, request in writing: a sandbox, CER/WER on our golden set, the license, an on-prem option, and the data-retention policy.

**Arshasb:** no public record was found under that name on arXiv, Hugging Face or OpenAlex. It may be an internal dataset name. Please point to its source; until then it cannot be used as evidence.

### 1.5 Persian datasets usable for training/evaluation

| Dataset | Size / type | License | Notes |
|---|---|---|---|
| [IDPL-PFOD2](https://arxiv.org/abs/2312.01177) | 2,003,541 printed images | check paper | CRNN and ViT baselines published |
| [Persian Pixel](https://arxiv.org/abs/2607.20385) | 343k+ synthetic image–text pairs | CC BY-SA 4.0 | Printed only, 25+ degradation models, 7-font strategy |
| [MuSTEL](https://arxiv.org/abs/2610.34148) | 14.5M line images, multilingual Persian/Arabic/English | check paper | Line-level, mixed-direction rendering |
| [Reza2kn/persian-handwriting-pages-369k](https://huggingface.co/datasets/Reza2kn/persian-handwriting-pages-369k) | handwriting pages | check card | Community dataset |
| [Reza2kn/persian-printed-ocr-3.5m](https://huggingface.co/datasets/Reza2kn/persian-printed-ocr-3.5m) | printed lines | check card | Community dataset |
| [mohajesmaeili/Persian_Arabic_TextLine_Image_Ocr_Medium](https://huggingface.co/datasets/mohajesmaeili/Persian_Arabic_TextLine_Image_Ocr_Medium) | text lines | check card | Used by the Qwen3-VL-2B fine-tune |

---

## 2. Math formula → LaTeX

### 2.1 Candidates

| Model | License | Self-host | Persian-text math evidence | Benchmark |
|---|---|---|---|---|
| **pix2tex (LaTeX-OCR)** | MIT ([repo](https://github.com/lukas-blecher/LaTeX-OCR)) | ✅ | **UNVERIFIED**; handwritten formulas only "kinda" supported per README | BLEU **0.88**, normed edit distance **0.10**, token accuracy **0.60** (README) |
| **Texify** | code repo; **weights CC BY-SA 4.0** ([repo](https://github.com/VikParuchuri/texify)) | ✅ | Works best with English; "other languages with similar character sets" | Inline-equation benchmark: BLEU **0.842**, METEOR **0.886**, Edit Distance **0.065**; pix2tex 0.383/0.543/0.353; Nougat 0.698/0.668/0.288 (README table) |
| **UniMERNet** | Apache-2.0 ([repo](https://github.com/opendatalab/UniMERNet), [paper](https://arxiv.org/abs/2404.15254)) | ✅ | **UNVERIFIED**; trained on UniMER-1M real-world formulas, evaluates handwritten expressions (HWE) | Reports BLEU, Edit Distance, ExpRate on UniMER-Test; a Pix2tex-only baseline reaches BLEU 0.911 on Simple Printed Expressions but fails on Complex Printed and Handwritten (paper) |
| **Nougat** | code MIT, **weights CC-BY-NC** ([repo](https://github.com/facebookresearch/nougat)) | ⚠️ | English/Latin only per README ("Chinese, Russian, Japanese etc. will not work") | Full-page academic PDF parser; strong on English arXiv math |
| **Surya 2.5** | weights OpenRAIL-M ([repo](https://github.com/datalab-to/surya)) | ✅ | **UNVERIFIED** | Inline equations returned as KaTeX-compatible LaTeX inside `<math>` tags |
| **MinerU formula module** | Apache-2.0 + terms ([repo](https://github.com/opendatalab/MinerU)) | ✅ | **UNVERIFIED** | Formula delimiters repaired in 4.4; OmniDocBench formula metrics are protocol-sensitive |
| **PaddleOCR-VL** | Apache-2.0 ([repo](https://github.com/PaddlePaddle/PaddleOCR)) | ✅ | **UNVERIFIED** | Formula recognition module; 94.5–97.44% OmniDocBench overall (all elements) |
| **Qwen3-VL / dots.mocr (VLM)** | Apache-2.0 / MIT | ✅ | **UNVERIFIED** | Can output LaTeX; formula metrics on OmniDocBench are omitted from the dots.mocr README "due to their high sensitivity to detection and matching protocols" |
| **CDM metric** | open code ([arXiv:2409.03643](https://arxiv.org/abs/2409.03643)) | ✅ | n/a | Recommended formula metric instead of raw BLEU |

### 2.2 What actually works today

- **Printed, isolated formulas (LTR math):** pix2tex/Texify/UniMERNet are usable. Texify has the best published edit distance on inline equations (0.065), UniMERNet is the most robust option for real-world and handwritten crops.
- **Formulas embedded in RTL Persian text:** no published system was evaluated on this. The practical approach is to **crop formulas with layout analysis, OCR them LTR, and reassemble** into the Persian Markdown; never ask one model to transcribe a mixed RTL/LTR line blindly.
- **Handwritten Persian math:** no public benchmark. Expect low accuracy and require human confirmation.
- **Evaluation subtlety:** BLEU is misleading for formulas (many equivalent LaTeX spellings). Use **CDM** as primary, normalized LaTeX edit distance as secondary, and a **KaTeX/MathJax compile check** as a hard gate.
- **Nougat is excluded** from the product: non-commercial weights and English/Latin-only.

---

## 3. Tables, diagrams, charts → LaTeX (TikZ) or structured output

### 3.1 Candidates

| Model | License | Self-host | Output | Evidence |
|---|---|---|---|---|
| **Surya 2.5 table_rec** | weights OpenRAIL-M ([repo](https://github.com/datalab-to/surya)) | ✅ | HTML `<table>` with `colspan`/`rowspan` | olmOCR-bench Tables **90.9** (Surya 2.5) |
| **MinerU table module** | Apache-2.0 + terms ([repo](https://github.com/opendatalab/MinerU)) | ✅ | HTML / Markdown | olmOCR-bench Tables **84.9** (MinerU 2.5.4, per the [dots.mocr README](https://github.com/studio-dots-ai/dots.ocr)) |
| **dots.mocr** | MIT weights ([card](https://huggingface.co/rednote-hilab/dots.mocr)) | ✅ | Markdown/HTML tables, SVG graphics | olmOCR-bench Tables **90.7**; chart→SVG **UniSVG** high-level **0.923** (dots.mocr) / **0.931** (dots.mocr-svg); **ChartMimic 0.772 / 0.905** |
| **PaddleOCR-VL** | Apache-2.0 ([repo](https://github.com/PaddlePaddle/PaddleOCR)) | ✅ | Markdown/JSON with table cell coordinates (PP-StructureV3) | OmniDocBench 94.5% (VL-1.5); table structure module included |
| **Docling + TableFormer** | MIT code, CDLA-Permissive-2.0 models ([models](https://huggingface.co/ds4sd/docling-models)) | ✅ | Table structure → Markdown/HTML | No Persian number; solid engineering, MIT |
| **DePlot** | Apache-2.0 ([model](https://huggingface.co/google/deplot)) | ✅ | Chart → data table | Plot-to-table translation; useful as a deterministic intermediate step |
| **ChartGemma** | MIT ([model](https://huggingface.co/ahmed-masry/chartgemma)) | ✅ | Chart → table / answer | Instruction-tuned on chart data |
| **Qwen3-VL / VLM for TikZ** | Apache-2.0 ([repo](https://github.com/QwenLM/Qwen3-VL)) | ✅ | LaTeX/TikZ text | **UNVERIFIED**; research-grade |

### 3.2 What actually works today vs marketing

- **Tables:** HTML/Markdown table extraction is production-grade for clean printed tables (TEDS ~0.85–0.93 class on English benchmarks). RTL tables are the trap: logical column order vs visual right-to-left order, and merged cells. Always round-trip: render the extracted table back and compare.
- **Charts:** chart **→ data table** is the reliable direction (DePlot, ChartGemma, dots.mocr-svg). Chart **→ TikZ** is not production-grade. Recent research on TikZ generation is active but immature: [Sketch2TikZ](https://arxiv.org/abs/2611.27620), [MathVis](https://arxiv.org/abs/2610.12954), [Edit2TikZ](https://arxiv.org/abs/2608.13441).
- **Diagrams:** geometry figures, circuits and chemistry are better handled by **structured specs + deterministic templates** (`tikz`, `circuitikz`, `mhchem`) than by free-form VLM output. Use a VLM only to classify the diagram and extract its parameters, then render with a template and let a human verify.
- **Honest limit:** no reviewed model produces trustworthy TikZ for arbitrary Persian textbook figures. Plan for a human step.

---

## 4. Recommended pipeline

```
┌────────────┐   ┌───────────────┐   ┌───────────────┐   ┌──────────────┐
│  Ingest &  │ → │ Layout / RTL  │ → │ Persian text  │ → │ Formula OCR  │
│ normalize  │   │ reading order │   │ OCR (primary) │   │ (crops)      │
└────────────┘   └───────────────┘   └───────────────┘   └──────────────┘
                                                                 ↓
┌────────────┐   ┌───────────────┐   ┌───────────────┐   ┌──────────────┐
│ Human      │ ← │ Quality score │ ← │ LaTeX/Markdown│ ← │ Tables &     │
│ confirmation│  │ & gating      │   │ assembly      │   │ charts       │
└────────────┘   └───────────────┘   └───────────────┘   └──────────────┘
```

### Stage 0 — Ingest / normalize

- **PDF with a text layer:** extract with PyMuPDF (AGPL-3.0, compatible with this AGPL repo) or pdfplumber (MIT) first. If the layer is Persian and sane, skip OCR; repair bidi order (`python-bidi`), normalize codepoints, and only OCR pages that are scans or have a broken layer.
- **DOCX:** `mammoth` / `python-docx` for text; extract embedded images for OCR.
- **Images/scans:** render at 200–300 DPI, deskew, denoise, split double pages. Keep the original for the review UI.
- **Page classifier:** text page / scan / formula-heavy / table-heavy / handwriting / blank. This decides which models run and keeps cost down.

### Stage 1 — Layout analysis and reading order

- Primary: **Surya 2.5 layout** (labels include Text, Table, Equation, Picture, Diagram, Form; reading order included) or **Docling** layout.
- Validate RTL reading order explicitly: multi-column pamphlets must be ordered right-to-left. This is a QA test, not an assumption.

### Stage 2 — Persian OCR

- Primary: **PaddleOCR-VL-1.5** block OCR (0.9B, Apache-2.0, Persian listed in the multilingual family).
- Cross-check: a Persian line model ([`WeightedAI/Persian_OCR`](https://huggingface.co/WeightedAI/Persian_OCR) or the Qwen3-VL-2B Persian fine-tune) on low-confidence lines.
- Adjudicator / hard pages: **Qwen3-VL-8B** with a Persian prompt and strict "copy, do not invent" instruction.
- Never auto-accept a block when the two models disagree beyond a threshold.

### Stage 3 — Formula OCR

- Crop every `Equation` block, run **UniMERNet** (printed + handwritten-capable); fall back to **Qwen3-VL** for crops that fail the compile check.
- Every formula must compile with KaTeX/MathJax before it can be accepted; otherwise it goes to the human queue.

### Stage 4 — Tables and charts

- Tables: **Surya table_rec** or the PaddleOCR table module → HTML; store cell coordinates for the review UI.
- Charts: **dots.mocr-svg** or DePlot/ChartGemma → data table; render TikZ from the data table with a template, not free-form.
- Diagrams: classify, extract parameters, render with a template (`tikz`, `circuitikz`, `mhchem`), human verifies.

### Stage 5 — LaTeX assembly

- Store **Markdown with `$...$` / `$$...$$` math** (consistent with ADR-0007), not raw LaTeX documents.
- Web rendering: KaTeX/MathJax inside an RTL container; math stays LTR, surrounding text RTL.
- Print/PDF export: **XePersian** with **bidi** on XeLaTeX/LuaLaTeX ([CTAN: xepersian](https://ctan.org/pkg/xepersian), [CTAN: bidi](https://ctan.org/pkg/bidi)). Wrap Latin/math runs in `\lr{}` when bidi's automatic handling is not enough.
- RTL tables: keep logical column order and let bidi place them; verify by rendering. This is a known source of silent column reversal.

### Stage 6 — Quality scoring

Per block: model confidence, cross-model agreement (normalized edit distance), KaTeX compile pass, LaTeX lint (balanced delimiters, unknown macros), table structure validation, Persian normalization check, number-preservation check (digits must match the image), language ID, and a "hallucination guard" (output length vs crop size, repeated n-grams, text not matching the crop's script). Aggregate to a page score.

### Stage 7 — Human confirmation UI

Side-by-side: original crop, editable text/LaTeX, live preview, confidence and error reasons. Approve / edit / reject; store diffs as future fine-tuning data. **No page is published without confirmation** in v1.

### Fallbacks

- **Second-best:** Qwen3-VL-8B end-to-end (one model for text, formulas, tables, charts) + Surya layout; simpler ops, more hallucination risk, needs stronger gating.
- **Lightweight:** Tesseract fas + pix2tex on CPU (no GPU), or Surya 2.5 alone on an 8 GB GPU. Lower accuracy, fine for drafts and for pamphlets whose PDF already has a text layer.

---

## 5. Hardware and serving plan

| Option | Hardware | What runs | Notes |
|---|---|---|---|
| **Dev / small prod** | 1× 24 GB GPU (RTX 4090, L4, A10) | Qwen3-VL-8B BF16 + Surya + UniMERNet | 8B BF16 weights ≈ 16 GB; KV cache and other models need the rest (engineering estimate, not a benchmark) |
| **Throughput prod** | 1× A100/H100 80 GB or 2× L4 | PaddleOCR-VL (0.9B), dots.mocr (3B), Qwen3-VL | vLLM continuous batching; Surya reaches **4.52 pages/s** on one H100 at 192 DPI with 32 concurrent requests, p50 6.8 s / p95 11.3 s per page ([Surya README](https://github.com/datalab-to/surya)) |
| **CPU / edge** | CPU-only | Tesseract fas, MinerU basic ONNX (2 GB RAM), pix2tex | MinerU documents CPU operation with ~0.8 GB models ([README](https://github.com/opendatalab/MinerU)) |
| **Domestic GPU cloud** | verify SKUs | same containers | Iranian providers (e.g. ArvanCloud, Parspack) must be checked for current GPU availability and pricing; **no public GPU price list was verifiable in this pass** |
| **API fallback** | foreign API | Gemini/GPT-class | Only for non-sensitive content and only if legally/technically accessible from Iran; keep it off the default path |

Serving notes:

- Use **vLLM** (OpenAI-compatible) for all VLM backends; it supports the models above (dots.mocr is integrated since vLLM 0.11 per its README).
- **Batch** by document, cache results by content hash, and run heavy jobs overnight.
- Quantize (INT8/AWQ) only after measuring the accuracy drop on the golden set.
- Keep the OCR service separate from the Next.js app (like the existing classroom mini-service); the app enqueues jobs and renders results.

---

## 6. Accuracy evaluation plan

### 6.1 Datasets

1. **Golden set (primary):** the repo's current fixtures are only `tests/e2e/fixtures/sample.pdf`, `sample.png` (1×1 px) and `sample.docx`, so they are smoke inputs, not evaluation data. Build a real set: **30–50 pamphlets, 300+ pages**, stratified by subject (math-heavy, geometry, literature), format (digital PDF, scanned PDF, photo, DOCX), and quality (clean/bad scans), with **double annotation** and adjudication. Split **by pamphlet**, never by page, into dev/test.
2. **Public Persian text:** IDPL-PFOD/IDPL-PFOD2 (printed), Persian Pixel (synthetic, CC BY-SA 4.0), MuSTEL (line-level multilingual), Reza2kn handwriting datasets (check licenses).
3. **Arabic-script handwriting:** ATHAAR or similar for transfer experiments.
4. **Formulas:** UniMER-Test ([HF](https://huggingface.co/datasets/wanderkid/UniMER_Dataset)) plus **200 hand-cropped formulas from our pamphlets**.
5. **Tables/charts:** OmniDocBench table pages plus 50 pamphlet tables / 30 charts.

### 6.2 Metrics

| Element | Primary | Secondary |
|---|---|---|
| Persian text | **CER**, **WER** after normalization (ی/ي, ک/ك, ZWNJ, digits) | diacritic-aware CER, number accuracy, insertion rate |
| Reading order | order accuracy | TED (tree edit distance) on layout |
| Formula | **CDM** ([arXiv:2409.03643](https://arxiv.org/abs/2409.03643)) | normalized LaTeX edit distance, BLEU, ExpRate, compile rate |
| Table | **TEDS**, TEDS-Struct | GriTS, cell-level F1 |
| Chart | data-table exact match | TEDS on the recovered table |
| Diagram/TikZ | render-and-compare SSIM | human rating |
| Hallucination | insertion rate on blank/noise pages | precision/recall at character level |
| Throughput | pages/min/GPU | p50/p95 latency |

### 6.3 Acceptance thresholds (proposal)

| Case | Threshold |
|---|---|
| Digital PDF text layer (after normalization) | CER ≤ 0.5%, numbers 100% preserved |
| Scanned printed Persian | CER ≤ 3%, WER ≤ 10% |
| Handwriting | CER ≤ 10%, **mandatory** human review |
| Formula | CDM ≥ 0.90 printed / ≥ 0.80 handwritten; compile rate ≥ 98%; **zero unreviewed formulas published** |
| Table | TEDS ≥ 0.85 |
| Reading order | ≥ 98% |
| Chart data extraction | exact match ≥ 0.80 on simple charts; human review below |
| Release gate | human confirmation for every page (or every low-confidence block) |

Thresholds are deliberately conservative for a first release; they should be revised with golden-set data, not lowered to make a model pass.

---

## 7. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| **Sanctions / export controls** | Foreign AI APIs, Docker Hub, GitHub releases and some package hosts are unreliable or blocked from Iran | Self-host weights; mirror models and artifacts in-country (ModelScope mirrors, Arvan/Parspack object storage); air-gapped artifact store; no runtime dependency on foreign APIs. The repo already has ADR-0010 for CI installs |
| **Licenses vs AGPLv3** | A wrong model license can poison distribution | AGPLv3 is compatible with Apache-2.0, MIT, CC BY-SA 4.0 and the OpenRAIL-M used by Surya (with conditions). **Exclude** non-commercial weights: Nougat (CC-BY-NC), GOT-OCR2 data (CC BY-NC 4.0). Track MinerU's additional terms (commercial license above 100M MAU or $20M monthly revenue, attribution for online services) and Surya's $5M revenue threshold. Keep LICENSE/NOTICE files; legal review before launch |
| **Model drift / supply chain** | A model revision silently changes accuracy | Pin HF revisions and hashes, vendor weights internally, record model cards, re-run the golden set before any upgrade |
| **Hallucination in VLM OCR** | Fluent but invented Persian text or wrong math in a published pamphlet | Cross-model agreement, confidence thresholds, compile checks, number/script guards, mandatory human review, no auto-publish |
| **Privacy of uploads** | Pamphlets may contain personal or student data | On-prem inference, encryption at rest, retention policy, no third-party API by default, consent for training on user content; comply with Iranian personal-data rules |
| **Copyright** | Pamphlets may be copyrighted | Rights attestation on upload; platform content stays CC BY-SA 4.0; no redistribution of scanned proprietary material |
| **RTL / typography** | Reversed columns, broken ZWNJ, wrong digits | Normalization + bidi-aware rendering + round-trip tests |
| **Handwriting** | Unreliable for everyone today | Scope out of v1 or human-review only |
| **GPU cost** | Ongoing operational cost | Small VLMs first (0.9B), batching, caching, CPU for text-layer PDFs, API fallback only for overflow |

---

## 8. Decision matrix

Scores 1–5 are expert judgments from the evidence above (5 = best). Weights: accuracy 30%, Persian support 20%, LaTeX support 15%, self-hostability 15%, cost 10%, maturity 10%. **These are provisional until the golden-set evaluation replaces them with measurements.**

### 8.1 End-to-end document engines

| Candidate | Accuracy | Persian | LaTeX | Self-host | Cost | Maturity | Weighted |
|---|---:|---:|---:|---:|---:|---:|---:|
| **PaddleOCR-VL-1.5** (0.9B) | 5 | 3 | 4 | 5 | 5 | 4 | **4.35** |
| **Qwen3-VL-8B-Instruct** | 4 | 3 | 4 | 5 | 4 | 4 | **3.95** |
| **MinerU 4.x** | 4 | 2 | 4 | 5 | 4 | 5 | **3.85** |
| **dots.mocr** (3B) | 5 | 2 | 3 | 5 | 4 | 3 | **3.80** |
| Gemini / GPT-class API | 5 | 4 | 4 | 1 | 2 | 5 | 3.75 (not deployable in Iran) |
| **Surya 2.5** | 4 | 2 | 3 | 4 | 5 | 4 | **3.55** |
| **olmOCR 0.4** | 4 | 1 | 3 | 5 | 3 | 4 | 3.30 |
| **InternVL 3.5** | 4 | 2 | 3 | 4 | 3 | 4 | 3.35 |
| **Tesseract 5 fas** | 2 | 3 | 1 | 5 | 5 | 5 | 3.10 |
| **EasyOCR fa** | 2 | 3 | 1 | 5 | 5 | 4 | 3.00 |
| **Kraken** | 3 | 2 | 1 | 5 | 4 | 4 | 3.00 |
| **GOT-OCR2** | 3 | 1 | 3 | 3 | 4 | 3 | 2.70 |
| **Docling** (as OCR engine) | 3 | 2 | 3 | 5 | 4 | 5 | 3.40 |

Justification highlights: PaddleOCR-VL wins on accuracy, cost and mature tooling; Qwen3-VL wins on versatility (text + math + charts + Persian fine-tunes) but costs a 24 GB GPU; Surya has the only published Persian number and a restrictive weight license; Tesseract stays relevant only as a CPU fallback.

### 8.2 Formula models

| Candidate | Accuracy | Persian | LaTeX | Self-host | Cost | Maturity | Weighted |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Texify** | 4 | 2 | 5 | 5 | 5 | 4 | **4.00** |
| **UniMERNet** | 4 | 2 | 5 | 5 | 4 | 4 | **3.90** |
| **Qwen3-VL-8B** | 4 | 3 | 4 | 5 | 4 | 4 | **3.95** |
| **pix2tex** | 3 | 1 | 5 | 5 | 5 | 5 | 3.60 |
| **Nougat** | 3 | 1 | 4 | 2 | 4 | 4 | 2.80 |

Recommendation: **UniMERNet** as the primary crop model (printed + handwritten coverage), **Texify** as the benchmark leader for printed inline math, **Qwen3-VL** as fallback for hard crops. Nougat is excluded by license.

### 8.3 Tables / charts / diagrams

| Candidate | Accuracy | Persian | LaTeX | Self-host | Cost | Maturity | Weighted |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Surya table_rec** | 5 | 2 | 4 | 4 | 5 | 4 | **4.00** |
| **PaddleOCR-VL table** | 5 | 3 | 4 | 5 | 5 | 4 | **4.35** |
| **MinerU table** | 4 | 2 | 4 | 5 | 4 | 5 | **3.85** |
| **dots.mocr-svg** (chart→SVG) | 4 | 2 | 3 | 5 | 4 | 3 | 3.50 |
| **Docling TableFormer** | 4 | 2 | 4 | 5 | 4 | 4 | 3.75 |
| **Qwen3-VL** (TikZ) | 3 | 3 | 4 | 5 | 4 | 4 | 3.65 |
| **DePlot** | 3 | 1 | 2 | 5 | 5 | 4 | 3.05 |
| **ChartGemma** | 3 | 1 | 2 | 5 | 4 | 3 | 2.75 |

---

## 9. Final recommendation

1. **Start with the primary pipeline:** PaddleOCR-VL-1.5 for document structure/text, Surya 2.5 for layout and reading order, UniMERNet for formula crops, Qwen3-VL-8B as adjudicator and for charts, plus the human confirmation UI. All are permissively licensed and self-hostable on one 24 GB GPU.
2. **Build the golden set before choosing a winner.** The Persian evidence is too thin to pick a single model on benchmarks; the golden set is the decision.
3. **Runner-up:** Qwen3-VL-8B end-to-end (simpler ops, stronger math/chart reasoning, more hallucination risk).
4. **Lightweight:** Tesseract fas + pix2tex on CPU for drafts and text-layer PDFs.
5. **Do not ship** any page without human confirmation in v1, and do not use non-commercial weights (Nougat, GOT-OCR2 data) in the product.

---

## 10. Open questions for the maintainer

1. **Arshasb:** what is it (dataset, vendor, internal corpus)? No public record was found.
2. **Vira / ParsOCR:** is there a vendor contact or documentation? Nothing public could be verified.
3. **Handwriting scope:** must v1 support handwritten pamphlets, or is human transcription acceptable?
4. **Output format:** Markdown + math (web) only, or also a print-ready PDF via XePersian?
5. **Data rights:** may user-uploaded pamphlets be used to fine-tune models (with consent), or is training data restricted to public datasets?
6. **GPU budget:** is a 24 GB GPU available on day one, or must v1 run on CPU?
7. **Golden-set sourcing:** can we use the seed pamphlets, and who can annotate them?

---

## Appendix A — Source index

Model/tool docs: [Tesseract](https://github.com/tesseract-ocr/tesseract) · [tessdata_best](https://github.com/tesseract-ocr/tessdata_best) · [EasyOCR](https://github.com/JaidedAI/EasyOCR) · [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) · [PaddleOCR-VL-1.5](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.5) · [Surya](https://github.com/datalab-to/surya) · [Kraken](https://github.com/mittagessen/kraken) · [dots.mocr](https://huggingface.co/rednote-hilab/dots.mocr) · [dots.ocr](https://github.com/studio-dots-ai/dots.ocr) · [MinerU](https://github.com/opendatalab/MinerU) · [MinerU LICENSE](https://raw.githubusercontent.com/opendatalab/MinerU/master/LICENSE.md) · [olmOCR](https://github.com/allenai/olmocr) · [Docling](https://github.com/docling-project/docling) · [docling-models](https://huggingface.co/ds4sd/docling-models) · [GOT-OCR2](https://github.com/Ucas-HaoranWei/GOT-OCR2.0) · [Qwen3-VL](https://github.com/QwenLM/Qwen3-VL) · [InternVL](https://github.com/OpenGVLab/InternVL) · [LaTeX-OCR](https://github.com/lukas-blecher/LaTeX-OCR) · [Texify](https://github.com/VikParuchuri/texify) · [UniMERNet](https://github.com/opendatalab/UniMERNet) · [Nougat](https://github.com/facebookresearch/nougat) · [DePlot](https://huggingface.co/google/deplot) · [ChartGemma](https://huggingface.co/ahmed-masry/chartgemma)

Papers and benchmarks: [IDPL-PFOD2](https://arxiv.org/abs/2312.01177) · [Farsi OCR engines on IDPL-PFOD](https://doi.org/10.30511/pcdp.2025.2052926.1018) · [Persian Pixel](https://arxiv.org/abs/2607.20385) · [MuSTEL](https://arxiv.org/abs/2610.34148) · [Qwen3-VL Technical Report](https://arxiv.org/abs/2511.21631) · [PaddleOCR-VL](https://arxiv.org/abs/2510.14528) · [dots.ocr](https://arxiv.org/abs/2512.02498) · [dots.mocr](https://arxiv.org/abs/2603.13032) · [UniMERNet](https://arxiv.org/abs/2404.15254) · [CDM](https://arxiv.org/abs/2409.03643) · [OpenITI Arabic-script OCR](https://arxiv.org/abs/1703.09550) · [ATHAAR](https://arxiv.org/abs/2611.08091) · [Arabic-script HTR gap](https://arxiv.org/abs/2606.18884) · [ArEssays](https://arxiv.org/abs/2611.32211) · [Sketch2TikZ](https://arxiv.org/abs/2611.27620) · [MathVis](https://arxiv.org/abs/2610.12954) · [Edit2TikZ](https://arxiv.org/abs/2608.13441) · [OCRBench v2](https://arxiv.org/abs/2501.00321) · [OmniDocBench](https://github.com/opendatalab/OmniDocBench) · [olmOCR-bench](https://huggingface.co/datasets/allenai/olmOCR-bench) · [UniMER-Test](https://huggingface.co/datasets/wanderkid/UniMER_Dataset)

Iranian/regional artifacts: [hezarai/trocr-base-fa-v2](https://huggingface.co/hezarai/trocr-base-fa-v2) · [WeightedAI/Persian_OCR](https://huggingface.co/WeightedAI/Persian_OCR) · [mohajesmaeili/Qwen3-VL-2B-Persian-Arabic-Ocr-v1.0](https://huggingface.co/mohajesmaeili/Qwen3-VL-2B-Persian-Arabic-Ocr-v1.0) · [ParsAiGroup/deepseek_ocr_hezar4k_persian](https://huggingface.co/ParsAiGroup/deepseek_ocr_hezar4k_persian) · [hezarai/parsynth-ocr-4m](https://huggingface.co/datasets/hezarai/parsynth-ocr-4m) · [Reza2kn/persian-handwriting-pages-369k](https://huggingface.co/datasets/Reza2kn/persian-handwriting-pages-369k)

Typesetting: [XePersian (CTAN)](https://ctan.org/pkg/xepersian) · [bidi (CTAN)](https://ctan.org/pkg/bidi)
