import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createHash } from "node:crypto";
import { signPurchaseHandoff } from "@/lib/payments/araf/handoff-token";

export async function GET(request: NextRequest) {
  const secret = request.headers.get("x-araf-handoff-secret");
  const expected = process.env.DD_ARAF_HANDOFF_SECRET;
  if (!expected || !secret || secret !== expected) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const order = request.nextUrl.searchParams.get("order_reference");
  if (!order) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const db = createAdminClient();
  const { data } = await db.from("orders").select("id,order_number,total_minor,currency,status,user_id").eq("order_number", order).maybeSingle();
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const customerRef = data.user_id ? createHash("sha256").update("dd-customer:" + data.user_id).digest("hex") : "";
  if (!customerRef) return NextResponse.json({ error: "missing_customer_ref" }, { status: 400 });
  const { token, payload } = signPurchaseHandoff({
    iss: process.env.DD_ARAF_HANDOFF_ISSUER ?? "dear-daily",
    aud: process.env.DD_ARAF_HANDOFF_AUDIENCE ?? "pay-with-araf",
    merchant_id: process.env.ARAF_MERCHANT_ID ?? "dear-daily",
    customer_ref: customerRef,
    order_reference: data.order_number,
    amount_kobo: data.total_minor,
    currency: "NGN",
    transaction_id: "dd-order-" + data.order_number + "-" + Date.now(),
  });
  await db.from("araf_purchase_handoff_tokens").insert({
    order_id: data.id,
    transaction_id: payload.transaction_id,
    order_reference: payload.order_reference,
    amount_kobo: payload.amount_kobo,
    currency: payload.currency,
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: new Date(payload.exp * 1000).toISOString(),
  });
  return NextResponse.json({ token, ...payload, order_status: data.status });
}
