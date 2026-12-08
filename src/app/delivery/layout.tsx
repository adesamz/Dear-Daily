import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOutAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: { default: "Deliveries", template: "%s · Dear and Daily Delivery" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#43283D" };

export default function DeliveryLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-cream">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-plum px-4 py-3 text-white">
        <Link href="/delivery" className="font-display text-xl !text-white">Dear and Daily · Deliveries</Link>
        <form action={signOutAction}><button type="submit" className="text-sm text-white/80">Sign out</button></form>
      </header>
      <main id="main" className="mx-auto max-w-xl px-4 py-6">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}
