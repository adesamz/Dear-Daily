import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { ADMIN_NAV } from "@/lib/admin/nav";
import { env, isDemo } from "@/lib/env";
import { signOutAction } from "@/app/actions/auth";
import { AdminMobileNav, AdminSidebar } from "@/components/admin/admin-nav";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Dear and Daily Admin" }, robots: { index: false, follow: false } };

async function Shell({ children }: { children: React.ReactNode }) {
  const viewer = await requireUser("/admin");
  if (viewer.needsMfa) redirect("/mfa?next=/admin");
  if (!viewer.isStaff) redirect("/account");
  if (viewer.roles.length === 1 && viewer.roles[0] === "delivery_personnel") redirect("/delivery");
  const groups = ADMIN_NAV.map((g) => ({ group: g.group, items: g.items.filter((i) => viewer.permissions.has(i.perm)) })).filter((g) => g.items.length);
  const testMode = env().PAYMENT_ENVIRONMENT === "test";
  return (
    <div className="min-h-dvh bg-[#faf6f0] lg:grid lg:grid-cols-[15.5rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto bg-plum p-5 lg:block">
        <Link href="/admin" className="mb-8 block font-display text-2xl !text-white">Dear and Daily<span className="ml-2 align-middle text-xs font-sans font-semibold uppercase tracking-widest text-white/50">Admin</span></Link>
        <AdminSidebar groups={groups} />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-[#faf6f0]/90 px-4 py-3 backdrop-blur sm:px-8">
          <AdminMobileNav groups={groups} />
          {isDemo() && <span className="rounded-full bg-plum px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">Demo site</span>}
          {testMode && <span className="rounded-full bg-[#fdf1d8] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--color-warning)]">Test payments mode</span>}
          <div className="ml-auto flex items-center gap-4 text-sm">
            <Link href="/" target="_blank" className="inline-flex items-center gap-1 text-plum hover:underline">View store <ExternalLink className="size-3.5" /></Link>
            <span className="hidden text-ink-muted sm:inline">{viewer.email}</span>
            <form action={signOutAction}><button type="submit" className="font-semibold text-plum hover:underline">Sign out</button></form>
          </div>
        </header>
        <main id="main" className="px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="p-8"><Skeleton className="h-10 w-64" /><Skeleton className="mt-6 h-64" /></div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
