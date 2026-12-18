import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { appEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { arafHandoffConfig, signHandoffToken } from "@/lib/araf-handoff";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

/**
 * Sends the signed-in customer to the Pay with ARAF portal with a short-lived signed token, so they get in
 * without creating or re-typing a password there. Signed-out visitors log in here first and come straight back.
 */
export async function GET(request: NextRequest) {
  // Demo-only: on the real shop this route does not exist.
  if (appEnv() === "production") return new NextResponse("Not found", { status: 404, headers: NO_STORE });

  const viewer = await getViewer();
  if (!viewer) {
    const login = new URL("/login", request.nextUrl.origin);
    login.searchParams.set("next", "/api/araf/handoff");
    return NextResponse.redirect(login, { headers: NO_STORE });
  }

  const config = arafHandoffConfig();
  if (!config) return NextResponse.json({ error: "Pay with ARAF sign-in is not configured." }, { status: 503, headers: NO_STORE });
  if (!viewer.email) return NextResponse.json({ error: "Your account has no email address." }, { status: 400, headers: NO_STORE });

  // Optional: lets the portal greet the customer by name. RLS-scoped to the signed-in user.
  const { data: profile } = await (await createClient()).from("profiles").select("full_name").eq("id", viewer.id).maybeSingle();
  const token = signHandoffToken(config.secret, { id: viewer.id, email: viewer.email, name: profile?.full_name });
  // The destination is fixed by configuration (never taken from the request), so this cannot be an open redirect.
  const target = new URL("/account/login", config.portalUrl);
  target.searchParams.set("token", token);
  return NextResponse.redirect(target, { headers: NO_STORE });
}
