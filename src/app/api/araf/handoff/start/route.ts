import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { HANDOFF_TTL_MS, isAllowedCallback, isAllowedReturnTo, randomCode, sha256Hex } from "@/lib/araf-handoff";
import { enforceRateLimit } from "@/lib/rate-limit";

/**
 * D&D-authenticated handoff start for ARAF customer login.
 * Requires an existing D&D session. Never exposes passwords/tokens to ARAF.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const redirectUri = url.searchParams.get("redirect_uri") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const nonce = url.searchParams.get("nonce") ?? "";
  const clientId = url.searchParams.get("client_id") ?? "";
  const returnTo = isAllowedReturnTo(url.searchParams.get("return_to")) ?? "/account";

  if (!state || state.length < 16 || !nonce || nonce.length < 16 || !clientId || !isAllowedCallback(redirectUri)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try { await enforceRateLimit(`araf-handoff-start:${ip}`, 20, 15 * 60_000); } catch { return NextResponse.json({ error: "rate_limited" }, { status: 429 }); }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) {
    const login = new URL("/login", url.origin);
    login.searchParams.set("next", url.pathname + url.search);
    return NextResponse.redirect(login);
  }

  const code = randomCode();
  const admin = createAdminClient();
  const { error } = await admin.from("dd_araf_handoff_codes").insert({
    code_hash: sha256Hex(code),
    user_id: user.id,
    client_id: clientId,
    redirect_uri: redirectUri,
    state_hash: sha256Hex(state),
    nonce_hash: sha256Hex(nonce),
    return_to: returnTo,
    expires_at: new Date(Date.now() + HANDOFF_TTL_MS).toISOString(),
  });
  if (error) return NextResponse.json({ error: "handoff_unavailable" }, { status: 503 });

  const dest = new URL(redirectUri);
  dest.searchParams.set("code", code);
  dest.searchParams.set("state", state);
  return NextResponse.redirect(dest);
}
