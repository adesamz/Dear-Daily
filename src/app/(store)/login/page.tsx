import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/auth-forms";
import { safeNextPath } from "@/lib/utils";

export const metadata = { title: "Sign in", robots: { index: false } };

async function Form({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <LoginForm next={safeNextPath(typeof sp.next === "string" ? sp.next : null, "/account")} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to track orders, reorder favourites and manage subscriptions.">
      <Suspense fallback={<LoginForm next="/account" />}><Form searchParams={searchParams} /></Suspense>
    </AuthShell>
  );
}
