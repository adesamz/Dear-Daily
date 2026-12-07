import "server-only";
import { env } from "@/lib/env";
import { liveClient } from "./live-client";
import { simulatorClient } from "./simulator-client";
import { ArafUnavailableError, type ArafClient } from "./types";

export function arafClient(): ArafClient {
  const mode = env().ARAF_MODE;
  if (mode === "simulator" && process.env.NODE_ENV !== "production") return simulatorClient;
  if (mode === "live") return liveClient;
  throw new ArafUnavailableError();
}

/** Live ARAF counts as unavailable until live-client.ts is implemented against ARAF's real API. */
export const LIVE_ARAF_IMPLEMENTED = false;

export function arafAvailable() {
  const mode = env().ARAF_MODE;
  return (mode === "simulator" && process.env.NODE_ENV !== "production") || (mode === "live" && LIVE_ARAF_IMPLEMENTED);
}

export * from "./types";
