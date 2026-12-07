import Link from "next/link";
import { Suspense } from "react";
import { signOutAction } from "@/app/actions/auth";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountNav } from "@/components/account/account-nav";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page py-10 sm:py-14">
      <div className="grid gap-10 lg:grid-cols-[14rem_1fr]">
        <aside aria-label="Account" className="space-y-6">
          <Link href="/account" className="font-display text-2xl text-plum">My account</Link>
          <Suspense fallback={<div className="h-10" />}><AccountNav /></Suspense>
          <form action={signOutAction}><button className="text-sm font-semibold text-ink-muted hover:text-plum" type="submit">Sign out</button></form>
        </aside>
        <div className="min-w-0">
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-48" /></div>}>{children}</Suspense>
        </div>
      </div>
    </div>
  );
}
