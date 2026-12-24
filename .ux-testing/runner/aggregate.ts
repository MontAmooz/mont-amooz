// Aggregate run evidence into findings, scores and the report set.
// Every number in the reports comes from recorded RunRecords; anything that
// is judgment is labeled as such.
import fs from "node:fs";
import path from "node:path";
import type { FrictionEvent, RunRecord } from "./core";

interface Finding {
  id: string;
  kind: string;
  title: string;
  description: string;
  route: string;
  severity: "critical" | "high" | "medium" | "low" | "suggestion";
  confidence: "high" | "medium" | "low";
  personas: string[];
  runs: string[];
  count: number;
  evidence: Array<{ runId: string; step: number; route: string; action: string; detail: string; screenshot?: string }>;
  recommendation: string;
}

const SEV_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, suggestion: 4 };

function walkRunFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkRunFiles(p));
    else if (entry.name === "run.json") out.push(p);
  }
  return out.sort();
}

function routeFamily(hash: string): string {
  const clean = (hash || "#/").split("?")[0];
  const seg = clean.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (!seg.length) return "#/ (خانه)";
  return `#/${seg[0]}`;
}

function normKey(s: string): string {
  return s
    .replace(/cm[a-z0-9]{20,}/gi, ":id")
    .replace(/\d{4,}/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
}

function frictionKey(e: FrictionEvent, run: RunRecord): string {
  const fam = routeFamily(e.route);
  switch (e.kind) {
    case "no_change_click":
      return `${e.kind}|${fam}|${normKey(e.label.replace(/^کلیک روی «|»$/g, ""))}`;
    case "auth_wall":
      return `${e.kind}|${fam}`;
    case "network_failure":
      return `${e.kind}|${normKey(e.label.split("?")[0])}|${normKey(e.detail)}`;
    case "console_error":
    case "page_error":
      return `${e.kind}|${normKey(e.detail)}`;
    default:
      return `${e.kind}|${fam}`;
  }
}

function findingTitle(kind: string, e: FrictionEvent): string {
  switch (kind) {
    case "no_change_click":
      return `کلیک بدون هیچ بازخوردی: ${e.label.replace(/^کلیک روی «|»$/g, "").slice(0, 60)}`;
    case "auth_wall":
      return `دیوارِ ورود وسط کار: ${e.label.replace(/^کلیک روی «|»$/g, "").slice(0, 60)}`;
    case "overflow_x":
      return `اسکرول افقی در viewport موبایل: ${e.label.slice(0, 60)}`;
    case "tiny_target":
      return `هدف‌های لمسی کوچک‌تر از ۴۴ پیکسل: ${e.label.slice(0, 60)}`;
    case "unlabeled_control":
      return `کنترل‌های بدون نام قابل‌دسترس: ${e.label.slice(0, 60)}`;
    case "focus_lost":
      return `فوکوس صفحه‌کلید بدون حلقهٔ مرئی: ${e.label.slice(0, 60)}`;
    case "jargon_overload":
      return `انبوه اصطلاح فنی برای کاربر تازه: ${e.detail.slice(0, 90)}`;
    case "console_error":
      return `خطای کنسول: ${e.detail.slice(0, 80)}`;
    case "page_error":
      return `خطای اجرای صفحه: ${e.detail.slice(0, 80)}`;
    case "network_failure":
      return `درخواست ناموفق شبکه: ${e.label.replace(/^https?:\/\/[^/]+/, "").slice(0, 70)} ${e.detail}`;
    case "slow_content":
      return `بارگذاری کند محتوا: ${e.label.slice(0, 60)}`;
    case "dead_end":
      return `بن‌بست در مسیر: ${e.label.slice(0, 60)}`;
    default:
      return `${kind}: ${e.label.slice(0, 60)}`;
  }
}

function recommendationFor(kind: string, e: FrictionEvent): string {
  switch (kind) {
    case "no_change_click":
      return "بعد از هر کلیک بازخورد فوری بدهید (تغییر وضعیت، اسپینر، پیام) یا عنصر غیرفعال را واضح غیرفعال نشان دهید.";
    case "auth_wall":
      return "پیش از باز کردن فرم ورود، دلیل نیاز به حساب را همان‌جا بگویید و بعد از ورود کاربر را به همان کار برگردانید.";
    case "overflow_x":
      return "در breakpoint موبایل، عنصر بیرون‌زده را پیدا و با max-width/شکستن متن اصلاح کنید؛ تست با ۳۶۰ و ۳۹۰ پیکسل.";
    case "tiny_target":
      return "هدف‌های لمسی را حداقل ۴۴×۴۴ پیکسل کنید (به‌ویژه آیکون‌ها و لینک‌های نوار پایین).";
    case "unlabeled_control":
      return "برای هر دکمه/آیکون نام قابل‌دسترس بگذارید (aria-label یا متن پنهان معنادار).";
    case "focus_lost":
      return "حلقهٔ فوکوس مرئی و پرکنتراست برای همهٔ عناصر تعاملی تضمین کنید.";
    case "jargon_overload":
      return "برای کاربر تازه، اصطلاحات فنی را با توضیح کوتاه یا واژهٔ ساده‌تر جایگزین کنید.";
    case "console_error":
    case "page_error":
      return "خطای کنسول را ریشه‌یابی و رفع کنید؛ خطاهای زمان اجرا اعتماد و پایداری را کم می‌کنند.";
    case "network_failure":
      return "پاسخ ناموفق API را بررسی کنید؛ در صورت خطای سرور، پیام قابل‌فهم و مسیر بازیابی نشان دهید.";
    case "slow_content":
      return "برای محتوای کند، اسکلتون/لودینگ و بازخورد پیشرفت نشان دهید.";
    case "dead_end":
      return "از بن‌بست یک راه خروج واضح (بازگشت، پیشنهاد جایگزین) بدهید.";
    default:
      return "بررسی و رفع شود.";
  }
}

export async function analyze(evidenceDir: string, outDir: string): Promise<void> {
  const runFiles = walkRunFiles(evidenceDir);
  if (!runFiles.length) throw new Error(`no run.json under ${evidenceDir}`);
  const runs: RunRecord[] = runFiles.map((f) => JSON.parse(fs.readFileSync(f, "utf8")) as RunRecord);
  fs.mkdirSync(outDir, { recursive: true });

  const manifestPath = path.join(evidenceDir, "manifest.json");
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : null;

  // ---------- findings ----------
  const clusters = new Map<string, { events: Array<{ e: FrictionEvent; run: RunRecord }>; first: FrictionEvent }>();
  for (const run of runs) {
    for (const e of run.friction) {
      const key = frictionKey(e, run);
      const c = clusters.get(key) ?? { events: [], first: e };
      c.events.push({ e, run });
      clusters.set(key, c);
    }
  }
  const findings: Finding[] = [];
  for (const [key, c] of clusters) {
    const kind = key.split("|")[0];
    const personas = [...new Set(c.events.map((x) => x.run.personaId))];
    const runIds = [...new Set(c.events.map((x) => x.run.runId))];
    const maxSev = c.events.reduce<string>((acc, x) => (SEV_ORDER[x.e.severity] < SEV_ORDER[acc] ? x.e.severity : acc), "low");
    const confidence = personas.length >= 2 || runIds.length >= 3 ? "high" : runIds.length >= 2 ? "medium" : "low";
    const evidence = c.events.slice(0, 8).map((x) => {
      const shot = x.run.steps[x.e.step]?.screenshot;
      return {
        runId: x.run.runId,
        step: x.e.step,
        route: x.e.route,
        action: x.run.steps[x.e.step]?.action ? JSON.stringify(x.run.steps[x.e.step].action).slice(0, 220) : "",
        detail: x.e.detail.slice(0, 260),
        screenshot: shot ? path.join(x.run.runId, shot) : undefined,
      };
    });
    findings.push({
      id: "",
      kind,
      title: findingTitle(kind, c.first),
      description: summarizeCluster(kind, c.events.map((x) => x.e)),
      route: routeFamily(c.first.route),
      severity: maxSev as Finding["severity"],
      confidence,
      personas,
      runs: runIds,
      count: c.events.length,
      evidence,
      recommendation: recommendationFor(kind, c.first),
    });
  }

  // task-level failures (runs that never reached the goal)
  const byScenario = new Map<string, RunRecord[]>();
  for (const r of runs) byScenario.set(r.scenarioId, [...(byScenario.get(r.scenarioId) ?? []), r]);
  for (const [scenario, rs] of byScenario) {
    const failed = rs.filter((r) => r.outcome !== "success");
    if (!failed.length) continue;
    const allFailed = failed.length === rs.length;
    findings.push({
      id: "",
      kind: "task_failure",
      title: `هدف سناریو «${rs[0].scenarioTitle}» تکمیل نشد (${failed.length} از ${rs.length} اجرا)`,
      description: `نتیجه‌ها: ${rs.map((r) => `${r.personaName}=${r.outcome}`).join("، ")}. دلایل: ${[...new Set(failed.map((r) => r.outcomeReason))].join("، ")}`,
      route: "#/",
      severity: allFailed ? "high" : "medium",
      confidence: rs.length >= 3 ? "high" : rs.length === 2 ? "medium" : "low",
      personas: [...new Set(failed.map((r) => r.personaId))],
      runs: failed.map((r) => r.runId),
      count: failed.length,
      evidence: failed.slice(0, 6).map((r) => ({ runId: r.runId, step: r.steps.length - 1, route: r.final.hash, action: "", detail: `${r.outcome}: ${r.outcomeReason}`, screenshot: r.screenshots[r.screenshots.length - 1] ? path.join(r.runId, r.screenshots[r.screenshots.length - 1]) : undefined })),
      recommendation: "موانع این سناریو را برطرف کنید؛ جزئیات قدم‌به‌قدم در فایل run همان اجرا ثبت شده است.",
    });
  }
  findings.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || b.count - a.count);
  findings.forEach((f, i) => (f.id = `F-${String(i + 1).padStart(2, "0")}`));

  // ---------- scores ----------
  const valid = runs.filter((r) => r.outcome !== "error");
  const successWeight = (o: string) => (o === "success" ? 1 : o === "partial" ? 0.5 : 0);
  const overall = valid.length ? Math.round((valid.reduce((a, r) => a + successWeight(r.outcome), 0) / valid.length) * 100) : 0;
  const byType = new Map<string, RunRecord[]>();
  // scenario type is not stored in RunRecord; approximate from id lists
  const DISCOVERY = new Set(["home-discovery", "discover-features", "find-math-pamphlet", "search-specific"]);
  for (const r of valid) {
    const t = DISCOVERY.has(r.scenarioId) ? "discovery" : r.scenarioId;
    byType.set(t, [...(byType.get(t) ?? []), r]);
  }
  const rate = (rs: RunRecord[]) => (rs.length ? Math.round((rs.reduce((a, r) => a + successWeight(r.outcome), 0) / rs.length) * 100) : 0);
  const discoveryScore = rate(valid.filter((r) => DISCOVERY.has(r.scenarioId)));
  const successByScenario = Object.fromEntries([...byScenario.entries()].map(([s, rs]) => [s, { runs: rs.length, success: rs.filter((r) => r.outcome === "success").length, rate: rate(rs) }]));
  const successByPersona = Object.fromEntries(
    [...new Set(valid.map((r) => r.personaId))].map((p) => {
      const rs = valid.filter((r) => r.personaId === p);
      return [p, { runs: rs.length, success: rs.filter((r) => r.outcome === "success").length, rate: rate(rs) }];
    })
  );

  // efficiency: successful runs are compared to the best step count for the same scenario
  const minSteps = new Map<string, number>();
  for (const r of valid.filter((r) => r.outcome === "success")) {
    minSteps.set(r.scenarioId, Math.min(minSteps.get(r.scenarioId) ?? Infinity, r.metrics.steps));
  }
  const successful = valid.filter((r) => r.outcome === "success");
  const efficiency = successful.length
    ? Math.round(successful.reduce((a, r) => a + Math.max(20, 100 - (r.metrics.steps - (minSteps.get(r.scenarioId) ?? r.metrics.steps)) * 4), 0) / successful.length)
    : 0;

  const countKind = (k: string) => findings.filter((f) => f.kind === k);
  const unlabeledPages = countKind("unlabeled_control");
  const focusIssues = countKind("focus_lost");
  const overflowPages = countKind("overflow_x");
  const tinyPages = countKind("tiny_target");
  const a11yRuns = valid.filter((r) => r.environment.accessibility === "keyboard");
  const mobileRuns = valid.filter((r) => r.environment.viewport.startsWith("390"));
  const slowRuns = valid.filter((r) => r.environment.network === "slow3g");
  const unlabeledControls = unlabeledPages.reduce((a, f) => a + f.count, 0);

  const accessibility = clampScore(100 - unlabeledControls * 6 - focusIssues.length * 5 - tinyPages.length * 2);
  const mobile = clampScore(100 - overflowPages.length * 15 - tinyPages.length * 6);
  const resilience = clampScore(
    40 + (a11yRuns.length ? rate(a11yRuns) * 0.2 : 0) + (slowRuns.length ? rate(slowRuns) * 0.4 : 0) - countKind("page_error").length * 10 - countKind("network_failure").filter((f) => f.severity === "high").length * 5
  );
  const clarity = clampScore(100 - countKind("no_change_click").length * 4 - countKind("jargon_overload").length * 3 - countKind("form_error_unclear").length * 5);
  const taskSuccessScore = overall;

  const scores = {
    taskSuccess: { value: taskSuccessScore, method: "100 × (موفق=۱ + نیمه‌موفق=۰٫۵) / اجراهای معتبر", runs: valid.length },
    discoverability: { value: discoveryScore, method: "نرخ موفقیت سناریوهای کشف/جستجو", runs: valid.filter((r) => DISCOVERY.has(r.scenarioId)).length },
    efficiency: { value: efficiency, method: "برای اجراهای موفق: ۱۰۰ − ۴×(قدم‌های اضافه بر بهترین اجرای همان سناریو)، کف ۲۰", runs: successful.length },
    clarity: { value: clarity, method: "۱۰۰ − ۴×(فقدان بازخورد) − ۳×(بار اصطلاحات) − ۵×(خطای مبهم فرم)", runs: valid.length },
    accessibility: { value: accessibility, method: "۱۰۰ − ۶×(کنترل بدون نام) − ۵×(مشکل فوکوس) − ۲×(هدف کوچک)", runs: a11yRuns.length + mobileRuns.length },
    mobile: { value: mobile, method: "۱۰۰ − ۱۵×(صفحهٔ دارای اسکرول افقی) − ۶×(صفحهٔ دارای هدف کوچک)", runs: mobileRuns.length },
    resilience: { value: resilience, method: "۴۰ + سهم اجرای دسترس‌پذیری + سهم اجرای شبکهٔ کند − جریمهٔ خطاها", runs: slowRuns.length + a11yRuns.length },
    trust: {
      value: null as number | null,
      method: "داوری ارزیاب با شواهد؛ لنگرها: ۱۰۰=شفافیت کامل داده و مجوزها، ۵۰=سیگنال‌های ناقص، ۰=نبود شفافیت",
      runs: valid.length,
    },
    overall: { value: Math.round((taskSuccessScore * 0.35 + discoveryScore * 0.15 + clarity * 0.15 + accessibility * 0.1 + mobile * 0.05 + resilience * 0.05 + efficiency * 0.1 + (50) * 0.05)), method: "میانگین وزنی: موفقیت ۳۵٪، کشف ۱۵٪، وضوح ۱۵٪، دسترس‌پذیری ۱۰٪، کارایی ۱۰٪، موبایل ۵٪، تاب‌آوری ۵٪، اعتماد ۵٪ (اعتماد موقتاً ۵۰ تا داوری)", runs: valid.length },
  };

  const result = {
    meta: {
      generatedAt: new Date().toISOString(),
      evidenceDir,
      runs: runs.length,
      scenarios: byScenario.size,
      personas: [...new Set(runs.map((r) => r.personaId))].length,
      environment: runs[0]?.environment,
      manifest,
    },
    rubric: scores,
    coverage: successByScenario,
    personaRates: successByPersona,
    outcomeCounts: runs.reduce<Record<string, number>>((a, r) => ((a[r.outcome] = (a[r.outcome] ?? 0) + 1), a), {}),
    findings,
    runs: runs.map((r) => ({
      runId: r.runId,
      persona: r.personaId,
      personaName: r.personaName,
      scenario: r.scenarioId,
      outcome: r.outcome,
      reason: r.outcomeReason,
      steps: r.metrics.steps,
      durationMs: r.durationMs,
      consoleErrors: r.metrics.consoleErrors,
      networkFailures: r.metrics.networkFailures,
      noOpClicks: r.metrics.noOpClicks,
      uniqueRoutes: r.metrics.uniqueRoutes,
      finalRoute: r.final.hash,
    })),
  };
  fs.writeFileSync(path.join(outDir, "test-results.json"), JSON.stringify(result, null, 2));

  // ---------- markdown reports ----------
  fs.writeFileSync(path.join(outDir, "all-findings.md"), renderAllFindings(result, runs));
  fs.writeFileSync(path.join(outDir, "critical-issues.md"), renderCritical(findings));
  fs.writeFileSync(path.join(outDir, "recommendations.md"), renderRecommendations(findings, scores));
  fs.writeFileSync(path.join(outDir, "executive-summary.md"), renderExecutive(result, findings, scores));
  fs.writeFileSync(path.join(outDir, "persona-feedback.md"), renderPersonaFeedback(runs, findings));
  fs.writeFileSync(path.join(outDir, "execution-log.md"), renderExecutionLog(runs, manifest));
  console.log(`[ux] reports written to ${outDir} (${findings.length} findings, ${runs.length} runs)`);
}

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function summarizeCluster(kind: string, events: FrictionEvent[]): string {
  const count = events.length;
  const severity = events[0].severity;
  return `در ${count} مشاهده با شدت «${severity}» ثبت شد. نمونه: ${events[0].detail.slice(0, 240)}`;
}

// ---------- markdown renderers ----------

function sevBadge(s: string): string {
  return { critical: "🔴 Critical", high: "🟠 High", medium: "🟡 Medium", low: "⚪ Low", suggestion: "💡 Suggestion" }[s] ?? s;
}

function renderAllFindings(result: { findings: Finding[]; meta: { runs: number; scenarios: number; personas: number } }, runs: RunRecord[]): string {
  const lines: string[] = [];
  lines.push("# همهٔ یافته‌ها (All Findings)");
  lines.push("");
  lines.push(`> ${result.meta.runs} اجرا · ${result.meta.scenarios} سناریو · ${result.meta.personas} شخصیت · تولید‌شده: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("| ID | شدت | دسته | عنوان | شخصیت‌ها | اجراها | اطمینان |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const f of result.findings) {
    lines.push(`| ${f.id} | ${sevBadge(f.severity)} | ${f.kind} | ${f.title.replace(/\|/g, "/")} | ${f.personas.join("، ")} | ${f.count} | ${f.confidence} |`);
  }
  lines.push("");
  for (const f of result.findings) {
    lines.push(`## ${f.id} — ${f.title}`);
    lines.push("");
    lines.push(`- **شدت:** ${sevBadge(f.severity)} · **اطمینان:** ${f.confidence} · **تکرار:** ${f.count} · **مسیر:** ${f.route}`);
    lines.push(`- **شخصیت‌ها:** ${f.personas.join("، ")}`);
    lines.push(`- **اجراها:** ${f.runs.join("، ")}`);
    lines.push(`- **توضیح:** ${f.description}`);
    lines.push(`- **پیشنهاد:** ${f.recommendation}`);
    if (f.evidence.length) {
      lines.push(`- **شواهد:**`);
      for (const ev of f.evidence.slice(0, 5)) {
        lines.push(`  - \`${ev.runId}\` قدم ${ev.step} در \`${ev.route}\`${ev.screenshot ? ` — اسکرین‌شات: \`${ev.screenshot}\`` : ""}${ev.detail ? ` — ${ev.detail.replace(/\n/g, " ").slice(0, 180)}` : ""}`);
      }
    }
    lines.push("");
  }
  void runs;
  return lines.join("\n");
}

function renderCritical(findings: Finding[]): string {
  const critical = findings.filter((f) => ["critical", "high"].includes(f.severity));
  const lines = ["# مشکلات بحرانی (Critical / High)", ""];
  if (!critical.length) lines.push("هیچ یافتهٔ Critical یا High ثبت نشد.");
  for (const f of critical) {
    lines.push(`## ${f.id} — ${f.title}`);
    lines.push("");
    lines.push(`- **شدت:** ${sevBadge(f.severity)} · **اطمینان:** ${f.confidence} · **مسیر:** ${f.route} · **تکرار:** ${f.count}`);
    lines.push(`- **شخصیت‌های درگیر:** ${f.personas.join("، ")}`);
    lines.push(`- **مراحل بازتولید:**`);
    const ev = f.evidence[0];
    if (ev) {
      lines.push(`  1. اجرای \`${ev.runId}\``);
      lines.push(`  2. رفتن به \`${ev.route}\``);
      if (ev.action) lines.push(`  3. انجام: \`${ev.action}\``);
      lines.push(`  4. مشاهده: ${ev.detail}`);
    }
    lines.push(`- **پیشنهاد اصلاح:** ${f.recommendation}`);
    lines.push("");
  }
  return lines.join("\n");
}

function renderRecommendations(findings: Finding[], scores: Record<string, { value: number | null }>): string {
  const lines = ["# پیشنهادهای اصلاحی (اولویت‌دار)", ""];
  const ranked = [...findings].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || b.personas.length - a.personas.length);
  ranked.slice(0, 20).forEach((f, i) => {
    lines.push(`${i + 1}. **${f.title}** (${sevBadge(f.severity)}، ${f.personas.length} شخصیت)`);
    lines.push(`   - ${f.recommendation}`);
  });
  lines.push("");
  lines.push("## امتیازهای فعلی");
  lines.push("");
  for (const [k, v] of Object.entries(scores)) lines.push(`- **${k}:** ${v.value ?? "در انتظار داوری"}`);
  return lines.join("\n");
}

function renderExecutive(result: { meta: { runs: number; personas: number; scenarios: number; environment?: unknown }; outcomeCounts: Record<string, number> }, findings: Finding[], scores: Record<string, { value: number | null; method: string }>): string {
  const bySev = (s: string) => findings.filter((f) => f.severity === s).length;
  const lines = [
    "# خلاصهٔ اجرایی — آزمون کاربران مصنوعی مُنت‌آموز",
    "",
    `> ${result.meta.runs} اجرای مستقل · ${result.meta.personas} شخصیت · ${result.meta.scenarios} سناریو · تولید‌شده در ${new Date().toISOString()}`,
    "",
    "## وضعیت کلی",
    "",
    `- نتیجهٔ اجراها: ${Object.entries(result.outcomeCounts).map(([k, v]) => `${k}=${v}`).join("، ")}`,
    `- یافته‌ها: ${findings.length} (Critical=${bySev("critical")}، High=${bySev("high")}، Medium=${bySev("medium")}، Low=${bySev("low")})`,
    `- امتیاز کلی تجربه: **${scores.overall.value}/۱۰۰** (روش: ${scores.overall.method})`,
    "",
    "## سه مانع مهم",
    "",
    ...findings.slice(0, 3).map((f) => `1. ${f.title} — ${sevBadge(f.severity)}`),
    "",
    "## آنچه خوب کار کرد",
    "",
    "See execution-log.md and test-results.json for the per-run evidence. Sections below are refined by the evaluator after evidence review.",
    "",
  ];
  return lines.join("\n");
}

function renderPersonaFeedback(runs: RunRecord[], findings: Finding[]): string {
  const byPersona = new Map<string, RunRecord[]>();
  for (const r of runs) byPersona.set(r.personaId, [...(byPersona.get(r.personaId) ?? []), r]);
  const lines = ["# بازخورد شخصیت‌ها", "", "> این بخش شبیه‌سازی است: جملات از رفتار ثبت‌شده و یافته‌های واقعی اجرا ساخته شده‌اند، نه از احساس انسان واقعی.", ""];
  for (const [pid, rs] of byPersona) {
    const name = rs[0].personaName;
    const success = rs.filter((r) => r.outcome === "success").length;
    const friction = findings.filter((f) => f.personas.includes(pid));
    lines.push(`## ${name} (\`${pid}\`)`);
    lines.push("");
    lines.push(`- **اجراها:** ${rs.length} · موفق: ${success} · نیمه‌موفق/رهاکرده: ${rs.length - success}`);
    lines.push(`- **میانگین قدم‌ها:** ${Math.round(rs.reduce((a, r) => a + r.metrics.steps, 0) / rs.length)} · **میانگین زمان:** ${Math.round(rs.reduce((a, r) => a + r.durationMs, 0) / rs.length / 1000)} ثانیه`);
    lines.push(`- **سناریوها:** ${rs.map((r) => `${r.scenarioId}=${r.outcome}`).join("، ")}`);
    lines.push(`- **مشکلات برخوردکرده:** ${friction.slice(0, 5).map((f) => f.title).join("؛ ") || "مشکل شاخصی ثبت نشد"}`);
    const thoughts = rs.map((r) => r.final.mentalModel).filter(Boolean);
    if (thoughts.length) {
      lines.push(`- **جمع‌بندی تجربه (شبیه‌سازی‌شده):** ${thoughts[thoughts.length - 1].worthContinuing} ${thoughts[thoughts.length - 1].canReachGoal}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function renderExecutionLog(runs: RunRecord[], manifest: unknown): string {
  const lines = ["# گزارش اجرای آزمون", ""];
  lines.push(`> محیط: ${JSON.stringify((manifest as { baseUrl?: string } | null)?.baseUrl ?? runs[0]?.environment.baseUrl ?? "local")}`);
  lines.push("");
  lines.push("| # | Run ID | شخصیت | سناریو | نتیجه | قدم | زمان (ثانیه) | خطای کنسول | خطای شبکه |");
  lines.push("|---|---|---|---|---|---|---|---|---|");
  runs.forEach((r, i) => {
    lines.push(`| ${i + 1} | \`${r.runId}\` | ${r.personaName} | ${r.scenarioId} | ${r.outcome} (${r.outcomeReason}) | ${r.metrics.steps} | ${Math.round(r.durationMs / 1000)} | ${r.metrics.consoleErrors} | ${r.metrics.networkFailures} |`);
  });
  lines.push("");
  return lines.join("\n");
}
