import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireServerSecret, safeEqual, sha256Hex } from "@/lib/araf-handoff";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try { await enforceRateLimit('araf-handoff-exchange:' + ip, 30, 15 * 60_000); } catch { return NextResponse.json({ error: "rate_limited" }, { status: 429 }); }
  const auth = request.headers.get("authorization");
  const secret = auth?.startsWith("Bearer ") ? auth.slice("Bearer ".length) : null;
  if (!requireServerSecret(secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { code?: string; state?: string; nonce?: string; redirect_uri?: string; client_id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_request" }, { status: 400 }); }
  const code = body.code ?? "";
  const state = body.state ?? "";
  const nonce = body.nonce ?? "";
  const redirectUri = body.redirect_uri ?? "";
  const clientId = body.client_id ?? "";
  if (!code || !state || !nonce || !redirectUri || !clientId) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const admin = createAdminClient();
  const codeHash = sha256Hex(code);
  const { data: row, error } = await admin
    .from("dd_araf_handoff_codes")
    .select("id,user_id,client_id,redirect_uri,state_hash,nonce_hash,return_to,expires_at,consumed_at")
    .eq("code_hash", codeHash)
    .maybeSingle();
  if (error || !row) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  if (row.consumed_at) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  if (new Date(row.expires_at).getTime() < Date.now()) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  if (!safeEqual(row.state_hash, sha256Hex(state))) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  if (!safeEqual(row.nonce_hash, sha256Hex(nonce))) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  if (row.redirect_uri !== redirectUri || row.client_id !== clientId) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });

  // Consume atomically.
  const { data: consumed } = await admin
    .from("dd_araf_handoff_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("consumed_at", null)
    .select("id,user_id,return_to")
    .maybeSingle();
  if (!consumed) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });

  const { data: userRes, error: userErr } = await admin.auth.admin.getUserById(row.user_id);
  if (userErr || !userRes.user) return NextResponse.json({ error: "invalid_grant" }, { status: 400 });
  const user = userRes.user;
  const fullName = (user.user_metadata?.full_name as string | undefined) ?? null;
  const phone = (user.user_metadata?.phone as string | undefined) ?? (user.phone ?? null);

  return NextResponse.json({
    issuer: process.env.DD_ARAF_HANDOFF_ISSUER ?? "dear-daily",
    subject: user.id,
    email: user.email ?? null,
    email_verified: !!user.email_confirmed_at,
    full_name: fullName,
    phone,
    return_to: row.return_to,
  });
}
