import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createHash } from "node:crypto";
import { verifyPurchaseHandoff } from "@/lib/payments/araf/handoff-token";

export async function POST(request: NextRequest) {
  let body: { token?: string; consume?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 }); }
  const token = body.token ?? "";
  if (!token) return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 });
  try {
    const claims = verifyPurchaseHandoff(token);
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const db = createAdminClient();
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
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "invalid_token" }, { status: 400 });
  }
}
