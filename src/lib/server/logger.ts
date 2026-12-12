// Minimal structured JSON logger — one line per event, no dependencies.
// Sensitive-looking keys are redacted before anything reaches stdout/stderr.
type Fields = Record<string, unknown>;
type Level = "info" | "warn" | "error";

const SENSITIVE_KEY = /password|token|secret|authorization|cookie/i;
const MAX_DEPTH = 4;

function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return "[truncated]";
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redact(item, depth + 1);
    }
    return out;
  }
  return value;
}

function write(level: Level, event: string, fields?: Fields): void {
  const record = {
    ...(fields ? (redact(fields) as Fields) : {}),
    ts: new Date().toISOString(),
    level,
    event,
  };
  let line: string;
  try {
    line = JSON.stringify(record);
  } catch {
    line = JSON.stringify({ ts: record.ts, level, event, fields: "[unserializable]" });
  }
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
