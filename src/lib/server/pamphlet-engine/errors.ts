// مُنت‌آموز — pamphlet engine errors (ADR-0023).

/** Thrown when the server tool needed for an export is missing/disabled. */
export class EngineUnavailableError extends Error {
  constructor(message = "موتور ساخت فایل این قالب روی سرور فعال نیست") {
    super(message);
    this.name = "EngineUnavailableError";
  }
}

/** Thrown when user content cannot be compiled/exported (message is Persian). */
export class EngineCompileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EngineCompileError";
  }
}
