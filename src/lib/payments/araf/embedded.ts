"use client";

/**
 * Opens Pay with ARAF's hosted checkout in a panel on this page (no redirect).
 * Resolves false when the SDK cannot be used, so the caller can fall back to a normal redirect.
 */
const SDK_URL = "https://checkout.pay.araf.ng/v1/araf.js";

type ArafGlobal = {
  open: (opts: { checkoutUrl: string; onClose?: () => void }) => void;
};

declare global {
  interface Window {
    ArafCheckout?: ArafGlobal;
  }
}

function loadSdk(): Promise<ArafGlobal | null> {
  if (window.ArafCheckout) return Promise.resolve(window.ArafCheckout);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => resolve(window.ArafCheckout ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

export async function openArafPanel(checkoutUrl: string, onClose: () => void): Promise<boolean> {
  const sdk = await loadSdk();
  if (!sdk) return false;
  sdk.open({ checkoutUrl, onClose });
  return true;
}
