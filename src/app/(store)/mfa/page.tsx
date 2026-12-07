import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { MfaPanel } from "@/components/auth/mfa";
import { safeNextPath } from "@/lib/utils";

export const metadata = { title: "Two-step verification", robots: { index: false } };

async function Panel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <MfaPanel next={safeNextPath(typeof sp.next === "string" ? sp.next : null, "/admin")} />;
}

export default function MfaPage({ searchParams }: PageProps<"/mfa">) {
  return (
    <AuthShell title="Two-step verification" subtitle="Staff accounts require an authenticator code for access to the admin area.">
      <Suspense fallback={null}><Panel searchParams={searchParams} /></Suspense>
    </AuthShell>
  );
}
