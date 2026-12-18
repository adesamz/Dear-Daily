import "server-only";

import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

export type PurchaseHandoffClaims = {
  iss: string;
  aud: string;
  merchant_id: string;
  customer_ref: string;
  order_reference: string;
  amount_kobo: number;
  currency: "NGN";
  transaction_id: string;
  iat: number;
  exp: number;
};

function b64url(input: Buffer | string) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return buf.toString("base64url");
}
function unb64url(input: string) {
  return Buffer.from(input, "base64url");
}

function getPrivateKey() {
  const pem = process.env.DD_ARAF_HANDOFF_PRIVATE_KEY;
  if (!pem) throw new Error("DD_ARAF_HANDOFF_PRIVATE_KEY is not configured");
  return createPrivateKey(pem.replace(/\\n/g, "\n"));
}
function getPublicKey() {
  const pem = process.env.DD_ARAF_HANDOFF_PUBLIC_KEY || process.env.ARAF_DD_HANDOFF_PUBLIC_KEY;
  if (!pem) throw new Error("DD_ARAF_HANDOFF_PUBLIC_KEY is not configured");
  return createPublicKey(pem.replace(/\\n/g, "\n"));
}

export function signPurchaseHandoff(claims: Omit<PurchaseHandoffClaims, "iat" | "exp"> & { ttlSeconds?: number }) {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + (claims.ttlSeconds ?? 10 * 60);
  const payload: PurchaseHandoffClaims = {
    iss: claims.iss,
    aud: claims.aud,
    merchant_id: claims.merchant_id,
    customer_ref: claims.customer_ref,
    order_reference: claims.order_reference,
    amount_kobo: claims.amount_kobo,
    currency: "NGN",
    transaction_id: claims.transaction_id,
    iat,
    exp,
  };
  const body = b64url(JSON.stringify(payload));
  const sig = sign(null, Buffer.from(body), getPrivateKey());
  return { token: `${body}.${b64url(sig)}`, payload };
}

export function verifyPurchaseHandoff(token: string): PurchaseHandoffClaims {
  const [body, sigPart] = token.split(".");
  if (!body || !sigPart) throw new Error("invalid_token");
  const ok = verify(null, Buffer.from(body), getPublicKey(), unb64url(sigPart));
  if (!ok) throw new Error("invalid_signature");
  const payload = JSON.parse(unb64url(body).toString("utf8")) as PurchaseHandoffClaims;
  const now = Math.floor(Date.now() / 1000);
  if (!payload.order_reference || !payload.merchant_id || !payload.transaction_id || !payload.customer_ref) throw new Error("invalid_claims");
  if (payload.currency !== "NGN" || !Number.isInteger(payload.amount_kobo) || payload.amount_kobo <= 0) throw new Error("invalid_claims");
  if (typeof payload.exp !== "number" || now > payload.exp) throw new Error("expired");
  if (typeof payload.iat !== "number" || payload.iat > now + 60) throw new Error("invalid_iat");
  return payload;
}
