import { describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: () => ({ ARAF_WEBHOOK_SECRET: "whsec_unit_test", ARAF_SECRET_KEY: "sk_test_unit", ARAF_BASE_URL: "" }),
}));

const { sandboxClient, ArafIgnoredEvent } = await import("@/lib/payments/araf/sandbox-client");
const { ArafUnavailableError } = await import("@/lib/payments/araf/types");

const SECRET = "whsec_unit_test";

function signed(body: object, t = Math.floor(Date.now() / 1000), secret = SECRET) {
  const raw = JSON.stringify(body);
  const v1 = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return { raw, headers: new Headers({ "ARAF-Signature": `t=${t},v1=${v1}` }) };
}

const release = {
  event_id: "evt_test_1",
  event: "goods.release_authorized",
  created_at: "2026-12-09T10:00:00.000Z",
  livemode: false,
  data: {
    application_reference: "ARAF-2026-000002",
    release_reference: "REL-000009",
    vendor_payment_amount: 45000000,
    currency: "NGN",
  },
};

describe("ARAF sandbox webhook verification", () => {
  it("accepts a correctly signed release and maps it to settled", async () => {
    const { raw, headers } = signed(release);
    const evt = await sandboxClient.verifyWebhook(raw, headers);
    expect(evt.eventId).toBe("evt_test_1");
    expect(evt.externalSessionId).toBe("ARAF-2026-000002");
    expect(evt.status).toBe("settled");
    expect(evt.settlement).toEqual({ reference: "REL-000009", amountMinor: 45000000, currency: "NGN" });
  });

  it("rejects a message signed with the wrong secret", async () => {
    const { raw, headers } = signed(release, undefined, "whsec_wrong");
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toBeInstanceOf(ArafUnavailableError);
  });

  it("rejects a stale timestamp", async () => {
    const { raw, headers } = signed(release, Math.floor(Date.now() / 1000) - 600);
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toThrow(/bad signature/);
  });

  it("rejects a live (non-sandbox) event", async () => {
    const { raw, headers } = signed({ ...release, livemode: true });
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toThrow(/not a sandbox event/);
  });

  it("acknowledges events that do not change order state", async () => {
    const { raw, headers } = signed({ ...release, event: "goods.dispatched" });
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toBeInstanceOf(ArafIgnoredEvent);
  });

  it("rejects a request with no signature header", async () => {
    const { raw } = signed(release);
    await expect(sandboxClient.verifyWebhook(raw, new Headers())).rejects.toThrow(/bad signature/);
  });
});
