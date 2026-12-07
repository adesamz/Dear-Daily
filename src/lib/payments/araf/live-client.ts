import "server-only";
import { env } from "@/lib/env";
import { ArafUnavailableError, type ArafClient } from "./types";

/**
 * LIVE ARAF CLIENT — NOT IMPLEMENTED BY DESIGN.
 *
 * ARAF's production API documentation, authentication scheme, webhook signature format and credentials
 * have not been provided. Inventing endpoints would be unsafe, so every method refuses to run.
 * To go live:
 *   1. Obtain ARAF's API documentation, sandbox + production credentials and a signed merchant agreement.
 *   2. Implement createSession / getStatus / verifyWebhook against the documented API.
 *   3. Map ARAF statuses onto ArafStatus and settlement data onto `settlement`.
 *   4. Run the ARAF test plan in ARAF_INTEGRATION.md end-to-end in ARAF's sandbox.
 *   5. Only then set ARAF_MODE=live and enable the provider in Admin → Payments.
 */
function notReady(): never {
  throw new ArafUnavailableError("Live ARAF integration is pending ARAF API documentation and credentials");
}

export const liveClient: ArafClient = {
  environment: "production",
  async createSession() {
    const e = env();
    if (!e.ARAF_BASE_URL || !e.ARAF_CLIENT_ID || !e.ARAF_CLIENT_SECRET || !e.ARAF_MERCHANT_ID) notReady();
    notReady();
  },
  async getStatus() {
    notReady();
  },
  async verifyWebhook() {
    notReady();
  },
};
