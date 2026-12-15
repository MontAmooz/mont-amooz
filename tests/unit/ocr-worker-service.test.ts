// Unit tests — P31.8 worker service wiring: env config parsing, engine
// factory selection (fake/http/auto, fail-closed in production) and the
// /health readiness endpoint. No model, no database, no Docker.
import { describe, expect, test } from "vitest";
import { HttpOcrEngine, createOcrEngineFromEnv } from "../../src/lib/ocr/engines/http";
import { FakeOcrEngine } from "../../src/lib/ocr/engines/fake";
import { OCR_HEARTBEAT_MS, OCR_SHUTDOWN_GRACE_MS } from "../../src/lib/ocr/constants";
import { parseWorkerConfig } from "../../mini-services/ocr-worker/config";
import { startHealthServer } from "../../mini-services/ocr-worker/health";
import {
  WORKER_MAX_BACKOFF_MS,
  errorBackoffMs,
  runWorkerLoop,
} from "../../mini-services/ocr-worker/loop";

/** ProcessEnv needs NODE_ENV in this repo (Next's global types); tests pin it. */
function env(vars: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return { NODE_ENV: "test", ...vars };
}

describe("parseWorkerConfig", () => {
  test("requires DATABASE_URL", () => {
    expect(() => parseWorkerConfig(env())).toThrow(/DATABASE_URL/);
    expect(() => parseWorkerConfig(env({ DATABASE_URL: "  " }))).toThrow(/DATABASE_URL/);
  });

  test("applies defaults", () => {
    const config = parseWorkerConfig(env({ DATABASE_URL: "file:/tmp/worker.db" }));
    expect(config.databaseUrl).toBe("file:/tmp/worker.db");
    expect(config.healthPort).toBe(3004);
    expect(config.healthHost).toBe("0.0.0.0");
    expect(config.pollIntervalMs).toBe(2000);
    expect(config.heartbeatMs).toBe(OCR_HEARTBEAT_MS);
    expect(config.shutdownGraceMs).toBe(OCR_SHUTDOWN_GRACE_MS);
    expect(config.workerId).toBeUndefined();
  });

  test("reads overrides", () => {
    const config = parseWorkerConfig(env({
      DATABASE_URL: "file:/data/montamooz.db?connection_limit=1",
      OCR_WORKER_PORT: "0",
      OCR_WORKER_HOST: "127.0.0.1",
      OCR_WORKER_POLL_MS: "250",
      OCR_WORKER_HEARTBEAT_MS: "5000",
      OCR_SHUTDOWN_GRACE_MS: "1000",
      OCR_WORKER_ID: "worker-a",
    }));
    expect(config).toEqual({
      databaseUrl: "file:/data/montamooz.db?connection_limit=1",
      healthPort: 0,
      healthHost: "127.0.0.1",
      pollIntervalMs: 250,
      heartbeatMs: 5000,
      shutdownGraceMs: 1000,
      workerId: "worker-a",
    });
  });

  test("rejects malformed numbers instead of silently defaulting", () => {
    const base = { DATABASE_URL: "file:/tmp/worker.db" };
    expect(() => parseWorkerConfig(env({ ...base, OCR_WORKER_PORT: "abc" }))).toThrow(
      /OCR_WORKER_PORT/
    );
    expect(() => parseWorkerConfig(env({ ...base, OCR_WORKER_PORT: "70000" }))).toThrow(
      /OCR_WORKER_PORT/
    );
    expect(() => parseWorkerConfig(env({ ...base, OCR_WORKER_POLL_MS: "0" }))).toThrow(
      /OCR_WORKER_POLL_MS/
    );
    expect(() => parseWorkerConfig(env({ ...base, OCR_WORKER_HEARTBEAT_MS: "1.5" }))).toThrow(
      /OCR_WORKER_HEARTBEAT_MS/
    );
  });
});

describe("createOcrEngineFromEnv", () => {
  test("defaults to the fake engine in dev/test", () => {
    expect(createOcrEngineFromEnv(env())).toBeInstanceOf(FakeOcrEngine);
    expect(createOcrEngineFromEnv(env({ OCR_ENGINE: "fake" }))).toBeInstanceOf(
      FakeOcrEngine
    );
  });

  test("auto picks http when a URL is set, fake otherwise (dev)", () => {
    expect(createOcrEngineFromEnv(env({ OCR_ENGINE: "auto" }))).toBeInstanceOf(
      FakeOcrEngine
    );
    const engine = createOcrEngineFromEnv(
      env({ OCR_ENGINE: "auto", OCR_ENGINE_URL: "http://127.0.0.1:8000" })
    );
    expect(engine).toBeInstanceOf(HttpOcrEngine);
    expect(engine.id).toBe("http");
  });

  test("http requires OCR_ENGINE_URL", () => {
    expect(() => createOcrEngineFromEnv(env({ OCR_ENGINE: "http" }))).toThrow(
      /OCR_ENGINE_URL/
    );
    expect(() =>
      createOcrEngineFromEnv(env({ OCR_ENGINE: "http", OCR_ENGINE_URL: "not-a-url" }))
    ).toThrow();
  });

  test("fails closed in production: no default engine, no fake", () => {
    const prod = env({ NODE_ENV: "production" });
    expect(() => createOcrEngineFromEnv(prod)).toThrow(/OCR_ENGINE/);
    expect(() => createOcrEngineFromEnv({ ...prod, OCR_ENGINE: "fake" })).toThrow(
      /موتور آزمایشی/
    );
    expect(() => createOcrEngineFromEnv({ ...prod, OCR_ENGINE: "auto" })).toThrow(
      /OCR_ENGINE_URL/
    );
    expect(() => createOcrEngineFromEnv({ ...prod, OCR_ENGINE: "http" })).toThrow(
      /OCR_ENGINE_URL/
    );
  });

  test("production http with a URL is accepted", () => {
    const engine = createOcrEngineFromEnv(
      env({ NODE_ENV: "production", OCR_ENGINE: "http", OCR_ENGINE_URL: "http://127.0.0.1:8000" })
    );
    expect(engine).toBeInstanceOf(HttpOcrEngine);
  });

  test("rejects unknown and not-yet-implemented engines", () => {
    expect(() => createOcrEngineFromEnv(env({ OCR_ENGINE: "ensemble" }))).toThrow(
      /ensemble/
    );
    expect(() => createOcrEngineFromEnv(env({ OCR_ENGINE: "magic" }))).toThrow(
      /magic/
    );
  });
});

describe("worker /health server", () => {
  test("200 with queue counters when db and engine are up", async () => {
    const handle = await startHealthServer({
      port: 0,
      host: "127.0.0.1",
      version: "test-1",
      getHealth: async () => ({ db: "up", engine: "up", queued: 2, running: 1 }),
    });
    try {
      expect(handle.port).toBeGreaterThan(0);
      const res = await fetch(`http://127.0.0.1:${handle.port}/health`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        ok: true,
        db: "up",
        engine: "up",
        queued: 2,
        running: 1,
        version: "test-1",
      });
    } finally {
      await handle.close();
    }
  });

  test("503 when the engine is down, without internals", async () => {
    const handle = await startHealthServer({
      port: 0,
      host: "127.0.0.1",
      version: "test-1",
      getHealth: async () => ({ db: "up", engine: "down" }),
    });
    try {
      const res = await fetch(`http://127.0.0.1:${handle.port}/health`);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({
        ok: false,
        db: "up",
        engine: "down",
        version: "test-1",
      });
    } finally {
      await handle.close();
    }
  });

  test("a throwing probe is reported as down (no error leak)", async () => {
    const handle = await startHealthServer({
      port: 0,
      host: "127.0.0.1",
      version: "test-1",
      getHealth: async () => {
        throw new Error("file:/secret/path.db is locked");
      },
    });
    try {
      const res = await fetch(`http://127.0.0.1:${handle.port}/health`);
      expect(res.status).toBe(503);
      const body = await res.text();
      expect(body).not.toContain("secret");
      expect(JSON.parse(body)).toMatchObject({ ok: false, db: "down", engine: "down" });
    } finally {
      await handle.close();
    }
  });

  test("404 for anything but GET /health", async () => {
    const handle = await startHealthServer({
      port: 0,
      host: "127.0.0.1",
      version: "test-1",
      getHealth: async () => ({ db: "up", engine: "up" }),
    });
    try {
      const other = await fetch(`http://127.0.0.1:${handle.port}/metrics`);
      expect(other.status).toBe(404);
      const post = await fetch(`http://127.0.0.1:${handle.port}/health`, { method: "POST" });
      expect(post.status).toBe(404);
    } finally {
      await handle.close();
    }
  });
});

describe("runWorkerLoop", () => {
  function fakeClock(start = 0) {
    let t = start;
    return { now: () => t, advance: (ms: number) => { t += ms; } };
  }

  test("shares one retention schedule across every runOnce call", async () => {
    const clock = fakeClock();
    const controller = new AbortController();
    const seen: unknown[] = [];
    const sleeps: number[] = [];
    await runWorkerLoop({
      signal: controller.signal,
      pollIntervalMs: 2000,
      now: clock.now,
      checkEngine: async () => ({ ok: true }),
      runOnce: async ({ retention }) => {
        seen.push(retention);
        return { kind: "IDLE", swept: 0 };
      },
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
        if (sleeps.length >= 4) controller.abort();
      },
    });
    // Same object every tick: the hourly sweep state must survive the loop.
    expect(seen).toHaveLength(4);
    expect(new Set(seen).size).toBe(1);
    expect(sleeps).toEqual([2000, 2000, 2000, 2000]);
  });

  test("caches the engine probe instead of one request per poll", async () => {
    const clock = fakeClock();
    const controller = new AbortController();
    let probes = 0;
    let sleeps = 0;
    await runWorkerLoop({
      signal: controller.signal,
      pollIntervalMs: 2000,
      engineCheckMs: 10_000,
      now: clock.now,
      checkEngine: async () => {
        probes++;
        return { ok: true };
      },
      runOnce: async () => ({ kind: "IDLE", swept: 0 }),
      sleep: async (ms) => {
        clock.advance(ms);
        if (++sleeps >= 8) controller.abort();
      },
    });
    // One probe at t=0, the next at t=10000 (6th poll): 2 probes for 8 polls.
    expect(probes).toBe(2);
  });

  test("skips claiming while the engine is unhealthy", async () => {
    const clock = fakeClock();
    const controller = new AbortController();
    let ran = 0;
    let unhealthy = 0;
    let sleeps = 0;
    await runWorkerLoop({
      signal: controller.signal,
      pollIntervalMs: 2000,
      now: clock.now,
      checkEngine: async () => ({ ok: false, detail: "down" }),
      onEngineUnhealthy: () => {
        unhealthy++;
      },
      runOnce: async () => {
        ran++;
        return { kind: "IDLE", swept: 0 };
      },
      sleep: async (ms) => {
        clock.advance(ms);
        if (++sleeps >= 3) controller.abort();
      },
    });
    expect(ran).toBe(0);
    expect(unhealthy).toBe(1);
  });

  test("one sleep per iteration with capped exponential backoff", async () => {
    const controller = new AbortController();
    const sleeps: number[] = [];
    await runWorkerLoop({
      signal: controller.signal,
      pollIntervalMs: 2000,
      checkEngine: async () => ({ ok: true }),
      runOnce: async () => {
        throw new Error("boom");
      },
      sleep: async (ms) => {
        sleeps.push(ms);
        if (sleeps.length >= 6) controller.abort();
      },
    });
    expect(sleeps).toEqual([2000, 4000, 8000, 16000, 32000, 60000]);
    expect(errorBackoffMs(10, 2000)).toBe(WORKER_MAX_BACKOFF_MS);
  });
});
