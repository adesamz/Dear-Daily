import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type Redirect = { from_path: string; to_path: string; status_code: number };
let redirectCache: { at: number; map: Map<string, Redirect> } | null = null;

async function loadRedirects(): Promise<Map<string, Redirect>> {
  if (redirectCache && Date.now() - redirectCache.at < 60_000) return redirectCache.map;
  const map = new Map<string, Redirect>();
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/redirects?select=from_path,to_path,status_code`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) for (const r of (await res.json()) as Redirect[]) map.set(r.from_path, r);
  } catch {
    // Redirects are best-effort; never block a request on them.
  }
  redirectCache = { at: Date.now(), map };
  return map;
}

const PROTECTED = ["/account", "/admin", "/delivery", "/mfa", "/araf-demo"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const redirect = (await loadRedirects()).get(pathname);
  if (redirect) return NextResponse.redirect(new URL(redirect.to_path + search, request.url), redirect.status_code);

  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Refreshes the session cookie when needed. Authorisation itself is enforced server-side and in the database.
  const { data } = await supabase.auth.getClaims();
  const isProtected = PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (isProtected && !data?.claims) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|placeholders/|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml)$).*)"],
};
