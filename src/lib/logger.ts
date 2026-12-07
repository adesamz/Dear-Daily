/** Structured JSON logger. Never pass secrets, card data, BVN/NIN or full contact details. */
type Level = "debug" | "info" | "warn" | "error";

function log(level: Level, event: string, data: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, event, time: new Date().toISOString(), ...data });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else if (process.env.NODE_ENV !== "test") console.log(line);
}

export const logger = {
  debug: (e: string, d?: Record<string, unknown>) => process.env.NODE_ENV === "development" && log("debug", e, d),
  info: (e: string, d?: Record<string, unknown>) => log("info", e, d),
  warn: (e: string, d?: Record<string, unknown>) => log("warn", e, d),
  error: (e: string, d?: Record<string, unknown>) => log("error", e, d),
};
