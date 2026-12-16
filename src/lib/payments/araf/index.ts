import "server-only";
import { arafSimulatorPermitted, env } from "@/lib/env";
import { liveClient } from "./live-client";
import { simulatorClient } from "./simulator-client";
import { sandboxArafConfigured, sandboxClient } from "./sandbox-client";
import { ArafUnavailableError, type ArafClient } from "./types";

export function arafClient(): ArafClient {
  const mode = env().ARAF_MODE;
  if (mode === "simulator" && arafSimulatorPermitted()) return simulatorClient;
  if (mode === "sandbox" && sandboxArafConfigured()) return sandboxClient;
  if (mode === "live") return liveClient;
  throw new ArafUnavailableError();
}

/** Live ARAF counts as unavailable until live-client.ts is implemented against ARAF's real API. */
export const LIVE_ARAF_IMPLEMENTED = false;

export function arafAvailable() {
  const mode = env().ARAF_MODE;
  return (mode === "simulator" && arafSimulatorPermitted()) ||
    (mode === "sandbox" && sandboxArafConfigured()) ||
    (mode === "live" && LIVE_ARAF_IMPLEMENTED);
}

export * from "./types";
