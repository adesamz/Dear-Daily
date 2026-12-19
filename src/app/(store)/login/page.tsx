import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/auth-forms";
import { safeNextPath } from "@/lib/utils";
import { IDLE_SIGN_OUT_MS } from "@/lib/idle";

export const metadata = { title: "Sign in", robots: { index: false } };

async function Form({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return (
    <>
      {sp.reason === "idle" && (
        <p role="status" className="mb-4 rounded-xl bg-cream-200/70 px-4 py-3 text-sm text-plum">
          You were signed out after {Math.round(IDLE_SIGN_OUT_MS / 60_000)} minutes without activity. Please sign in again.
        </p>
      )}
      <LoginForm next={safeNextPath(typeof sp.next === "string" ? sp.next : null, "/account")} />
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to track orders, reorder favourites and manage subscriptions.">
      <Suspense fallback={<LoginForm next="/account" />}><Form searchParams={searchParams} /></Suspense>
    </AuthShell>
  );
}
