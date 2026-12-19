/// <reference types="bun-types" />
// Bounded before/after benchmark for the hot API paths added in PL-05/PL-08/
// PL-13: the library list (per-entry access checks) and the version-publish
// fan-out to bookmarkers.
//
//   TEST_PORT=3007 bun scripts/perf-hot-paths.ts \
//     [--library 150] [--bookmarkers 100] [--iterations 30] [--json out.json]
//
// Phase A spawns the same ephemeral server + throwaway SQLite DB the
// integration suite uses (tests/helpers/server.ts), seeds the fixture over the
// public API and reports HTTP p50/p95 for:
//   GET  /api/v1/library
//   POST /api/v1/pamphlets/[id]/versions   (notifies every bookmarker)
// Phase B opens its own throwaway DB and reports Prisma query counts +
// latency for the library row fetch, the access check (loop vs batch) and the
// bookmarker notification fan-out, plus a lineDiff micro-measure at handout
// size (POST /versions runs it inline).
// Run it on the baseline commit and after the change; paste both JSON blobs
// into the PR.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { startTestServer, stopTestServer, api, createPamphlet, registerUser } from "../tests/helpers/server";

type Options = { library: number; bookmarkers: number; iterations: number; jsonFile?: string };

function parseArgs(argv: string[]): Options {
  const o: Options = { library: 150, bookmarkers: 100, iterations: 30 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = argv[i + 1];
    switch (arg) {
      case "--library": o.library = Number(value); i++; break;
      case "--bookmarkers": o.bookmarkers = Number(value); i++; break;
      case "--iterations": o.iterations = Number(value); i++; break;
      case "--json": o.jsonFile = value; i++; break;
      default: throw new Error(`unknown argument: ${arg}`);
    }
  }
  for (const [k, v] of Object.entries({ library: o.library, bookmarkers: o.bookmarkers, iterations: o.iterations })) {
    if (!Number.isFinite(v) || v < 1) throw new Error(`--${k} must be >= 1`);
  }
  return o;
}

const percentile = (sorted: number[], p: number) => {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
};

const summary = (latencies: number[]) => {
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    n: sorted.length,
    p50: +percentile(sorted, 50).toFixed(1),
    p95: +percentile(sorted, 95).toFixed(1),
    max: +((sorted.at(-1) ?? 0)).toFixed(1),
  };
};

// One query listener for the whole run; counted() points it at the current sink.
let activeSink: string[] | null = null;

/** Client with query events enabled — typed so `$on("query", …)` typechecks. */
function createInstrumentedClient(url: string) {
  return new PrismaClient({ datasourceUrl: url, log: [{ level: "query", emit: "event" }] });
}

/** Run `fn` while counting the Prisma queries it issues on the shared client. */
async function counted<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number; queries: number }> {
  const seen: string[] = [];
  activeSink = seen;
  const started = performance.now();
  const result = await fn();
  const ms = performance.now() - started;
  // Prisma emits query events just after completion; give the queue a beat.
  await new Promise((r) => setTimeout(r, 50));
  activeSink = null;
  return { result, ms, queries: seen.length };
}

async function timed(fn: () => Promise<void>, warmup: number, iterations: number): Promise<number[]> {
  for (let i = 0; i < warmup; i++) await fn();
  const latencies: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const started = performance.now();
    await fn();
    latencies.push(performance.now() - started);
  }
  return latencies;
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));
  process.env.AUTH_SECRET ??= "test-secret-at-least-32-bytes-long-for-bench-only";
  const report: Record<string, unknown> = { options };
  let perfDbPath: string | null = null;
  let client: ReturnType<typeof createInstrumentedClient> | null = null;

  try {
    // ---------- Phase A: HTTP latency on the integration helper's server ----------
    const { baseUrl } = await startTestServer();
    report.baseUrl = baseUrl;

    const author = await registerUser(baseUrl);
    const student = await registerUser(baseUrl);
    const bookmarkerUsers: Awaited<ReturnType<typeof registerUser>>[] = [];
    for (let i = 0; i < options.bookmarkers; i++) bookmarkerUsers.push(await registerUser(baseUrl));

    const pamphletIds: string[] = [];
    for (let i = 0; i < options.library; i++) {
      pamphletIds.push(await createPamphlet(baseUrl, author.cookie, { title: `بنچ جزوه ${i}` }));
    }
    const targetId = await createPamphlet(baseUrl, author.cookie, { title: "بنچ جزوهٔ هدف" });

    for (const pamphletId of pamphletIds) {
      const r = await api(baseUrl, "/api/v1/library", { method: "POST", cookie: student.cookie, json: { pamphletId } });
      if (r.status !== 201) throw new Error(`POST /library -> ${r.status}`);
    }
    for (const b of bookmarkerUsers) {
      const r = await api(baseUrl, "/api/v1/bookmarks", { method: "POST", cookie: b.cookie, json: { pamphletId: targetId } });
      if (r.status !== 201) throw new Error(`POST /bookmarks -> ${r.status}`);
    }
    console.log(`seeded over HTTP: library=${options.library} bookmarkers=${options.bookmarkers}`);

    const listLatency = await timed(
      async () => {
        const r = await api(baseUrl, "/api/v1/library", { cookie: student.cookie });
        if (r.status !== 200) throw new Error(`GET /library -> ${r.status}`);
      },
      5,
      options.iterations
    );
    const publishLatency = await timed(
      async () => {
        const content = `نسخهٔ بنچ\n\n${"محتوای نسخهٔ بنچ برای اندازه‌گیری اعلان. ".repeat(8)}\n${Date.now()}`;
        const r = await api(baseUrl, `/api/v1/pamphlets/${targetId}/versions`, {
          method: "POST",
          cookie: author.cookie,
          json: { content, changeSummary: "بنچ" },
        });
        if (r.status !== 201) throw new Error(`POST /versions -> ${r.status} ${JSON.stringify(r.data)}`);
      },
      1,
      Math.max(5, Math.min(10, options.iterations))
    );
    report.http = {
      "GET /api/v1/library": summary(listLatency),
      "POST /api/v1/pamphlets/[id]/versions": summary(publishLatency),
    };
    await stopTestServer();

    // ---------- Phase B: query counts on our own throwaway DB ----------
    perfDbPath = `/tmp/oeg-perf-db-${Date.now()}.db`;
    const perfDbUrl = `file:${perfDbPath}`;
    const repoRoot = path.resolve(import.meta.dirname, "..");
    execSync(`bunx prisma db push --skip-generate --accept-data-loss`, {
      cwd: repoRoot,
      env: { ...process.env, DATABASE_URL: perfDbUrl },
      stdio: "pipe",
    });
  client = createInstrumentedClient(perfDbUrl);
    // src/lib/db.ts reuses globalThis.prisma when it is already set, so every
    // src module imported below runs on this instrumented client.
    (globalThis as { prisma?: PrismaClient }).prisma = client;
    client.$on("query", (q) => activeSink?.push(q.query));

    const benchUser = (n: string) =>
      client!.user.create({ data: { email: `${n}-${Date.now()}-${Math.random().toString(36).slice(2)}@bench.local`, passwordHash: "x", fullName: n } });
    const authorRow = await benchUser("author");
    const studentRow = await benchUser("student");
    const bookmarkerRows = [] as { id: string }[];
    for (let i = 0; i < options.bookmarkers; i++) bookmarkerRows.push(await benchUser(`bookmarker-${i}`));

    await client.pamphlet.createMany({
      data: Array.from({ length: options.library }, (_, i) => ({
        title: `بنچ ${i}`,
        authorId: authorRow.id,
        grade: "دهم",
        subject: "ریاضی",
        teachingMethod: "مفهومی",
        difficulty: "متوسط",
      })),
    });
    const ids = (await client.pamphlet.findMany({ where: { authorId: authorRow.id }, select: { id: true } })).map((p) => p.id);
    const target = await client.pamphlet.create({
      data: {
        title: "هدف",
        authorId: authorRow.id,
        grade: "دهم",
        subject: "ریاضی",
        teachingMethod: "مفهومی",
        difficulty: "متوسط",
        versions: { create: { versionNumber: 1, content: "محتوای اولیهٔ جزوه برای بنچ.", createdById: authorRow.id, approvedAt: new Date(), approvedById: authorRow.id } },
      },
      select: { id: true },
    });
    await client.libraryEntry.createMany({ data: ids.map((pamphletId) => ({ userId: studentRow.id, pamphletId })) });
    await client.bookmark.createMany({ data: bookmarkerRows.map((u) => ({ userId: u.id, pamphletId: target.id })) });

    // Same queries the library route runs for its rows.
    const ENTRY_INCLUDE = {
      pamphlet: {
        select: {
          id: true, title: true, grade: true, subject: true,
          author: { select: { fullName: true } },
          versions: { where: { approvedAt: { not: null } }, orderBy: { versionNumber: "desc" as const }, take: 1, select: { versionNumber: true, createdAt: true } },
        },
      },
    };
    const rowsQuery = await counted(async () => {
      const rows = await client!.libraryEntry.findMany({
        where: { userId: studentRow.id },
        orderBy: [{ lastOpenedAt: "desc" }, { addedAt: "desc" }],
        include: ENTRY_INCLUDE,
      });
      const bookmarks = await client!.bookmark.findMany({ where: { userId: studentRow.id }, select: { pamphletId: true } });
      return { rows, bookmarks };
    });
    const rows = rowsQuery.result.rows;

    const access = await import("@/lib/server/access");
    const loop = await counted(async () => {
      const out: unknown[] = [];
      for (const row of rows) out.push(await access.canReadPamphlet(studentRow.id, row.pamphletId));
      return out;
    });
    const batchFn = (access as { canReadPamphlets?: (u: string, ids: string[]) => Promise<Map<string, unknown>> })
      .canReadPamphlets;
    const batch = batchFn ? await counted(() => batchFn(studentRow.id, rows.map((r) => r.pamphletId))) : null;

    const notifyMod = await import("@/lib/server/version-notify");
    const notifyRuns: { ms: number; queries: number }[] = [];
    for (let i = 0; i < 3; i++) {
      const run = await counted(() =>
        notifyMod.notifyBookmarkersOfApprovedVersion({
          pamphletId: target.id,
          pamphletTitle: "هدف",
          versionNumber: 100 + i,
          actorId: authorRow.id,
        })
      );
      notifyRuns.push({ ms: +run.ms.toFixed(1), queries: run.queries });
    }

    // lineDiff at handout size — runs inline in POST /versions.
    const { lineDiff } = await import("@/lib/diff");
    const bigA = Array.from({ length: 1000 }, (_, i) => `خط ${i}: محتوای ثابت جزوه`).join("\n");
    const bigB = Array.from({ length: 1000 }, (_, i) => `خط ${i}: محتوای ${i % 7 === 0 ? "تغییریافته" : "ثابت"} جزوه`).join("\n");
    const diffRuns: number[] = [];
    for (let i = 0; i < 5; i++) {
      const started = performance.now();
      lineDiff(bigA, bigB);
      diffRuns.push(+(performance.now() - started).toFixed(1));
    }

    report.db = {
      "library rows + bookmarks (2 route queries)": { ms: +rowsQuery.ms.toFixed(1), queries: rowsQuery.queries, rows: rows.length },
      "access loop (route baseline)": { ms: +loop.ms.toFixed(1), queries: loop.queries },
      "access batch (route after fix)": batch
        ? { ms: +batch.ms.toFixed(1), queries: batch.queries }
        : "not exported yet (baseline run)",
      "notify fan-out x3 (M bookmarkers)": notifyRuns,
      "lineDiff 1000x1000 lines (x5 ms)": diffRuns,
    };

    const text = JSON.stringify(report, null, 2);
    console.log(text);
    if (options.jsonFile) {
      fs.writeFileSync(options.jsonFile, text + "\n");
      console.log(`perf-hot-paths: wrote ${options.jsonFile}`);
    }
    return 0;
  } finally {
    await stopTestServer().catch(() => undefined);
    await client?.$disconnect().catch(() => undefined);
    try {
      if (perfDbPath && fs.existsSync(perfDbPath)) fs.unlinkSync(perfDbPath);
    } catch { /* best effort */ }
  }
}

if (import.meta.main) process.exit(await main());
