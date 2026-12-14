import "server-only";
import { env } from "@/lib/env";
import { liveClient } from "./live-client";
import { sandboxClient } from "./sandbox-client";
import { ArafUnavailableError, type ArafClient } from "./types";

export function arafClient(): ArafClient {
  const mode = env().ARAF_MODE;
  // "simulator" is no longer supported; use sandbox for real ARAF test checkouts.
  if (mode === "sandbox" && env().APP_ENV !== "production") return sandboxClient;
  if (mode === "live") return liveClient;
  throw new ArafUnavailableError();
}

/** Live ARAF counts as unavailable until live-client.ts is implemented against ARAF's real API. */
export const LIVE_ARAF_IMPLEMENTED = false;

export function arafAvailable() {
  const mode = env().ARAF_MODE;
  return (mode === "sandbox" && env().APP_ENV !== "production") || (mode === "live" && LIVE_ARAF_IMPLEMENTED);
}

export * from "./types";
