// Owns the isolated test stack (ephemeral app copy + throwaway SQLite DB +
// real classroom-service + gateway) by reusing the project's proven E2E
// orchestrator. Nothing here touches the maintainer's dev server or dev DB.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const READY_FILE = "/tmp/oeg-e2e-ready.txt";
const LOG_DIR = "/tmp/opencode";

export interface Stack {
  baseUrl: string;
  proc: ChildProcess | null; // null when an existing stack was reused
}

async function urlAlive(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return res.status < 600;
  } catch {
    return false;
  }
}

export async function startStack(repoRoot: string, timeoutMs = 8 * 60 * 1000): Promise<Stack> {
  // Reuse a stack that is already up (e.g. a previous command in the same session).
  try {
    const ready = JSON.parse(fs.readFileSync(READY_FILE, "utf8")) as { gwUrl?: string };
    if (ready.gwUrl && (await urlAlive(ready.gwUrl))) {
      console.log(`[ux] reusing running stack at ${ready.gwUrl}`);
      return { baseUrl: ready.gwUrl, proc: null };
    }
  } catch {
    /* no ready file */
  }
  try {
    fs.unlinkSync(READY_FILE);
  } catch {
    /* none */
  }
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const logPath = path.join(LOG_DIR, "ux-stack.log");
  const log = fs.createWriteStream(logPath, { flags: "a" });
  log.write(`\n=== start ${new Date().toISOString()} ===\n`);
  const proc = spawn("bun", ["tests/e2e/server-main.ts"], {
    cwd: repoRoot,
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  proc.stdout?.pipe(log);
  proc.stderr?.pipe(log);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`stack orchestrator exited early (code ${proc.exitCode}) — see ${logPath}`);
    try {
      const ready = JSON.parse(fs.readFileSync(READY_FILE, "utf8")) as { gwUrl?: string };
      if (ready.gwUrl && (await urlAlive(ready.gwUrl))) {
        console.log(`[ux] stack ready at ${ready.gwUrl} (log: ${logPath})`);
        return { baseUrl: ready.gwUrl, proc };
      }
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`stack did not become ready in ${timeoutMs}ms — see ${logPath}`);
}

export async function stopStack(stack: Stack): Promise<void> {
  if (!stack.proc?.pid) return;
  try {
    process.kill(-stack.proc.pid, "SIGTERM");
  } catch {
    stack.proc.kill("SIGTERM");
  }
  const deadline = Date.now() + 90_000;
  while (stack.proc.exitCode === null && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 500));
  }
  if (stack.proc.exitCode === null) {
    try {
      process.kill(-stack.proc.pid, "SIGKILL");
    } catch {
      /* gone */
    }
  }
  try {
    fs.unlinkSync(READY_FILE);
  } catch {
    /* best effort */
  }
}
