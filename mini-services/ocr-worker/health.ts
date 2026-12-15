// P31.8 — worker readiness endpoint (design §9.2): a tiny node:http server,
// the same pattern as the classroom service's /health.
//
//   GET /health → 200 { ok: true, db: "up", engine: "up", queued, running, version }
//                 503 { ok: false, db: "down" | engine: "down" } (no internals)
//
// The probe is dependency-injected so tests cover both branches without a DB.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface OcrWorkerHealthState {
  db: "up" | "down";
  engine: "up" | "down";
  queued?: number;
  running?: number;
}

export interface OcrWorkerHealth extends OcrWorkerHealthState {
  ok: boolean;
  version: string;
}

export interface HealthServerOptions {
  port: number;
  host?: string;
  version: string;
  getHealth: () => Promise<OcrWorkerHealthState>;
}

export interface HealthServerHandle {
  server: Server;
  /** Actual bound port (useful when `port: 0`). */
  port: number;
  close: () => Promise<void>;
}

export async function startHealthServer(opts: HealthServerOptions): Promise<HealthServerHandle> {
  const server = createServer((req, res) => {
    void respond(req.url ?? "/", req.method ?? "GET", res);
  });

  async function respond(
    url: string,
    method: string,
    res: import("node:http").ServerResponse
  ): Promise<void> {
    try {
      if (method !== "GET" || url.split("?")[0] !== "/health") {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "not found" }));
        return;
      }
      let state: OcrWorkerHealthState;
      try {
        state = await opts.getHealth();
      } catch {
        // The probe itself failed: report the two dependencies as down and
        // never leak the error (it may carry paths or connection strings).
        state = { db: "down", engine: "down" };
      }
      const body: OcrWorkerHealth = {
        ok: state.db === "up" && state.engine === "up",
        db: state.db,
        engine: state.engine,
        ...(state.queued !== undefined ? { queued: state.queued } : {}),
        ...(state.running !== undefined ? { running: state.running } : {}),
        version: opts.version,
      };
      res.writeHead(body.ok ? 200 : 503, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    } catch {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, opts.host ?? "0.0.0.0", () => {
      server.off("error", reject);
      resolve();
    });
  });

  return {
    server,
    port: (server.address() as AddressInfo).port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        // Idle keep-alive sockets would otherwise hold close() open forever.
        server.closeAllConnections?.();
      }),
  };
}
