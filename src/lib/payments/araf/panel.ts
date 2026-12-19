"use client";

/**
 * Pay with ARAF embedded checkout: opens the Bank-hosted checkout in a secure panel over the current Dear & Daily
 * page (Pay with ARAF's /v1/araf.js SDK), the way Paystack's inline checkout works on other shops.
 *
 * The BVN, date of birth, utility bill and terms are collected by Pay with ARAF inside its own sandboxed frame;
 * Dear & Daily never sees them. When the panel closes, the shopper lands on the order page, which reads the
 * status from our own records (webhooks), never from the panel.
 *
 * If the panel can't open (script blocked or slow, checkout never reports ready), we fall back to the previous
 * behaviour: a full-page redirect to the same checkout.
 */

type ArafSdk = {
  origin: string;
  open: (o: { checkoutUrl: string; onClose?: (e: { reason: string }) => void; onEvent?: (e: { type: string }) => void }) => { close: (reason?: string) => void };
};
declare global {
  interface Window { ArafCheckout?: ArafSdk }
}

const SCRIPT_TIMEOUT_MS = 10_000;
// The checkout server can take up to a minute to wake up; the panel shows its own loading screen meanwhile.
const READY_TIMEOUT_MS = 75_000;

function checkoutOrigin(url: string): string | null {
  try {
    const u = new URL(url);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !local) return null;
    if (!/^\/c\/[A-Za-z0-9_-]{6,80}\/?$/.test(u.pathname)) return null;
    return u.origin;
  } catch {
    return null;
  }
}

function loadSdk(origin: string): Promise<ArafSdk> {
  const existing = window.ArafCheckout;
  if (existing && existing.origin === origin) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${origin}/v1/araf.js`;
    s.async = true;
    const timer = window.setTimeout(() => reject(new Error("timeout")), SCRIPT_TIMEOUT_MS);
    s.onload = () => {
      window.clearTimeout(timer);
      const sdk = window.ArafCheckout;
      if (sdk && sdk.origin === origin) resolve(sdk);
      else reject(new Error("sdk"));
    };
    s.onerror = () => { window.clearTimeout(timer); reject(new Error("load")); };
    document.head.appendChild(s);
  });
}

/** Opens the panel; resolves once it's open (or once we've fallen back to a redirect). */
export async function openArafPanel(checkoutUrl: string, returnTo?: string): Promise<void> {
  const origin = checkoutOrigin(checkoutUrl);
  const fallback = () => window.location.assign(checkoutUrl);
  if (!origin || !returnTo || !returnTo.startsWith("/")) return fallback();
  let sdk: ArafSdk;
  try {
    sdk = await loadSdk(origin);
  } catch {
    return fallback();
  }
  let ready = false;
  let fellBack = false;
  let panel: { close: (reason?: string) => void } | null = null;
  const timer = window.setTimeout(() => {
    if (ready) return;
    fellBack = true;
    panel?.close("timeout");
    fallback();
  }, READY_TIMEOUT_MS);
  try {
    panel = sdk.open({
      checkoutUrl,
      onEvent: (e) => { if (e.type === "araf:ready") { ready = true; window.clearTimeout(timer); } },
      onClose: () => {
        window.clearTimeout(timer);
        if (!fellBack) window.location.assign(returnTo);
      },
    });
  } catch {
    window.clearTimeout(timer);
    fallback();
  }
}
