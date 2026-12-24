// CLI entry for the UX persona runner.
//   bun .ux-testing/runner/main.ts run [--concurrency 2] [--only id] [--persona id] [--runs N] [--base-url URL] [--out DIR]
//   bun .ux-testing/runner/main.ts analyze [--evidence DIR] [--out DIR]
import fs from "node:fs";
import path from "node:path";
import type { MatrixEntry, Persona, RunRecord, Scenario } from "./core";
import { launchBrowser, runOne } from "./runner";
import { startStack, stopStack, type Stack } from "./stack";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const UX = path.join(ROOT, ".ux-testing");

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function readJson<T>(p: string): T {
  return JSON.parse(fs.readFileSync(p, "utf8")) as T;
}

async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

async function cmdRun(): Promise<void> {
  const personas = readJson<Persona[]>(path.join(UX, "personas", "personas.json"));
  const scenarios = readJson<Scenario[]>(path.join(UX, "scenarios", "scenarios.json"));
  const matrix = readJson<MatrixEntry[]>(path.join(UX, "scenarios", "matrix.json"));
  const only = arg("only");
  const onlyList = only ? only.split(",").map((s) => s.trim()).filter(Boolean) : null;
  const onlyPersona = arg("persona");
  const runsLimit = Number(arg("runs", "0"));
  const concurrency = Number(arg("concurrency", "2"));
  const seedBase = Number(arg("seed", String(Math.floor(Date.now() / 1000) % 100000)));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const evidenceRoot = path.resolve(ROOT, arg("out", path.join(".ux-testing", "evidence", stamp)));
  fs.mkdirSync(evidenceRoot, { recursive: true });

  // expand the matrix
  const plan: Array<{ persona: Persona; scenario: Scenario; repeat: number; seed: number; runId: string }> = [];
  let n = 0;
  for (const entry of matrix) {
    if (onlyList && !onlyList.includes(entry.scenario)) continue;
    const scenario = scenarios.find((s) => s.id === entry.scenario);
    if (!scenario) throw new Error(`matrix references unknown scenario: ${entry.scenario}`);
    const assigned = entry.personas
      .map((id) => personas.find((p) => p.id === id))
      .filter((p): p is Persona => Boolean(p));
    if (!assigned.length) throw new Error(`scenario ${entry.scenario} has no valid personas`);
    if (onlyPersona) {
      const keep = assigned.filter((p) => p.id === onlyPersona);
      if (!keep.length) continue;
      assigned.splice(0, assigned.length, ...keep);
    }
    const total = runsLimit > 0 ? Math.min(runsLimit, entry.runs) : entry.runs;
    for (let r = 0; r < total; r++) {
      const persona = assigned[r % assigned.length];
      const repeat = Math.floor(r / assigned.length) + 1;
      n++;
      plan.push({
        persona,
        scenario,
        repeat,
        seed: seedBase * 1000 + n * 37,
        runId: `R${String(n).padStart(2, "0")}-${scenario.id}-${persona.id}-r${repeat}`,
      });
    }
  }
  if (!plan.length) throw new Error("no runs matched the filters");

  let stack: Stack | null = null;
  let baseUrl = arg("base-url");
  if (!baseUrl) {
    stack = await startStack(ROOT);
    baseUrl = stack.baseUrl;
  }
  console.log(`[ux] ${plan.length} runs · concurrency ${concurrency} · base ${baseUrl} · evidence ${path.relative(ROOT, evidenceRoot)}`);

  const browser = await launchBrowser(!flag("headed"));
  const warmRoutes = new Set<string>();
  const startedAt = new Date().toISOString();
  let done = 0;
  const records: RunRecord[] = [];
  try {
    const results = await pool(plan, concurrency, async (item) => {
      try {
        const rec = await runOne(browser, {
          runId: item.runId,
          persona: item.persona,
          scenario: item.scenario,
          repeat: item.repeat,
          seed: item.seed,
          baseUrl: baseUrl!,
          evidenceRoot,
          warmRoutes,
        });
        done++;
        console.log(`[ux] ${done}/${plan.length} ${item.runId} → ${rec.outcome} (${rec.outcomeReason}) · ${rec.metrics.steps} steps · ${Math.round(rec.durationMs / 1000)}s`);
        return rec;
      } catch (e) {
        done++;
        console.error(`[ux] ${item.runId} FAILED:`, e instanceof Error ? e.message : e);
        return null;
      }
    });
    for (const r of results) if (r) records.push(r);
  } finally {
    await browser.close().catch(() => undefined);
    if (stack && !flag("keep-stack")) await stopStack(stack);
    else if (stack) console.log("[ux] stack kept running (--keep-stack); reuse it with --base-url");
  }

  const manifest = {
    startedAt,
    finishedAt: new Date().toISOString(),
    baseUrl,
    evidenceRoot,
    planned: plan.length,
    completed: records.length,
    outcomes: records.reduce<Record<string, number>>((acc, r) => ((acc[r.outcome] = (acc[r.outcome] ?? 0) + 1), acc), {}),
    runs: records.map((r) => ({ runId: r.runId, persona: r.personaId, scenario: r.scenarioId, outcome: r.outcome, reason: r.outcomeReason, steps: r.metrics.steps })),
  };
  fs.writeFileSync(path.join(evidenceRoot, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`[ux] done: ${manifest.outcomes && JSON.stringify(manifest.outcomes)}`);
}

async function cmdAnalyze(): Promise<void> {
  const { analyze } = await import("./aggregate");
  const evidenceDir = path.resolve(ROOT, arg("evidence", "") ?? latestEvidence());
  const outDir = path.resolve(ROOT, arg("out", path.join(".ux-testing", "reports")));
  await analyze(evidenceDir, outDir);
}

function latestEvidence(): string {
  const base = path.join(UX, "evidence");
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).sort() : [];
  if (!dirs.length) throw new Error("no evidence directory found");
  return path.join(".ux-testing", "evidence", dirs[dirs.length - 1]);
}

const cmd = process.argv[2];
if (cmd === "run") await cmdRun();
else if (cmd === "analyze") await cmdAnalyze();
else {
  console.log("usage: bun .ux-testing/runner/main.ts <run|analyze> [options]");
  process.exit(2);
}
