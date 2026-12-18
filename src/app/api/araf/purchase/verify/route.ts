import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createHash } from "node:crypto";
import { verifyPurchaseHandoff } from "@/lib/payments/araf/handoff-token";

export async function POST(request: NextRequest) {
  let body: { token?: string; order_reference?: string; consume?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 }); }

  const token = body.token ?? "";
  const orderRef = body.order_reference ?? "";
  const secret = request.headers.get("x-araf-handoff-secret");
  const expected = process.env.DD_ARAF_HANDOFF_SECRET;

  // token-based verify is allowed with valid signature; order_reference lookup requires server secret
  if (!token && !orderRef) return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 });
  if (orderRef && (!expected || !secret || secret !== expected)) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (body.consume && process.env.DD_ARAF_ALLOW_CONSUME !== "true") {
    return NextResponse.json({ ok: false, error: "consume_disabled_use_araf_authoritative_consume" }, { status: 403 });
  }

  try {
    const db = createAdminClient();
    const tokenToVerify = token;
    if (!tokenToVerify && orderRef) {
      const { data: row } = await db
        .from("araf_purchase_handoff_tokens")
        .select("id,order_reference,amount_kobo,currency,transaction_id,expires_at,consumed_at")
        .eq("order_reference", orderRef)
        .is("consumed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!row) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
      // We can't reconstruct token from hash; return stored trusted claims for server-to-server order lookup.
      // Caller must have provided secret (checked above).
      const expired = new Date(row.expires_at).getTime() < Date.now();
      if (expired) return NextResponse.json({ ok: false, error: "expired" }, { status: 400 });
      if (body.consume) {
        const { data: consumed } = await db.from("araf_purchase_handoff_tokens").update({ consumed_at: new Date().toISOString() }).eq("id", row.id).is("consumed_at", null).select("id").maybeSingle();
        if (!consumed) return NextResponse.json({ ok: false, error: "already_consumed" }, { status: 409 });
      }
      return NextResponse.json({ ok: true, merchant_id: process.env.ARAF_MERCHANT_ID ?? "dear-daily", order_reference: row.order_reference, amount_kobo: row.amount_kobo, currency: row.currency, transaction_id: row.transaction_id, expires_at: row.expires_at, consumed: !!body.consume, source: "order_lookup" });
    }

    const claims = verifyPurchaseHandoff(tokenToVerify);
    const tokenHash = createHash("sha256").update(tokenToVerify).digest("hex");
    const { data: row } = await db.from("araf_purchase_handoff_tokens").select("id,consumed_at,expires_at,amount_kobo,order_reference,transaction_id").eq("token_hash", tokenHash).maybeSingle();
    if (row?.consumed_at) return NextResponse.json({ ok: false, error: "already_consumed" }, { status: 409 });
    if (row && (row.amount_kobo !== claims.amount_kobo || row.order_reference !== claims.order_reference || row.transaction_id !== claims.transaction_id)) {
      return NextResponse.json({ ok: false, error: "claim_mismatch" }, { status: 400 });
    }
    if (body.consume && row) {
      const { data: consumed } = await db.from("araf_purchase_handoff_tokens").update({ consumed_at: new Date().toISOString() }).eq("id", row.id).is("consumed_at", null).select("id").maybeSingle();
      if (!consumed) return NextResponse.json({ ok: false, error: "already_consumed" }, { status: 409 });
    }
    return NextResponse.json({
      ok: true,
      merchant_id: claims.merchant_id,
      order_reference: claims.order_reference,
      amount_kobo: claims.amount_kobo,
      currency: claims.currency,
      transaction_id: claims.transaction_id,
      expires_at: claims.exp,
      issued_at: claims.iat,
      consumed: !!(body.consume && row),
      source: "token",
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "invalid_token" }, { status: 400 });
  }
}
