import Link from "next/link";
import { ArrowRight, ShieldCheck, Truck } from "lucide-react";
import { myOrders } from "@/lib/account";
import { arafHandoffConfig } from "@/lib/araf-handoff";
import { createClient } from "@/lib/supabase/server";
import { OrderList } from "@/components/account/order-list";
import { Button } from "@/components/ui/button";

export const metadata = { title: "My account", robots: { index: false } };

export default async function AccountHome() {
  const { viewer, orders } = await myOrders(3);
  const sb = await createClient();
  const [{ data: profile }, { count: subs }] = await Promise.all([
    sb.from("profiles").select("full_name").eq("id", viewer.id).maybeSingle(),
    sb.from("subscriptions").select("id", { count: "exact", head: true }).eq("user_id", viewer.id).neq("status", "cancelled"),
  ]);
  const first = profile?.full_name?.split(" ")[0];
  return (
    <div className="space-y-10">
      <header>
        <h1 className="display-md">Hello{first ? `, ${first}` : ""}</h1>
        <p className="mt-2 text-ink-muted">{viewer.email}</p>
      </header>
      {(viewer.isStaff || viewer.permissions.has("delivery.perform")) && (
        <div className="flex flex-wrap gap-3">
          {viewer.roles.some((r) => r !== "delivery_personnel") && viewer.isStaff && <Button asChild variant="outline"><Link href="/admin"><ShieldCheck /> Admin</Link></Button>}
          {viewer.roles.includes("delivery_personnel") && <Button asChild variant="outline"><Link href="/delivery"><Truck /> Delivery portal</Link></Button>}
        </div>
      )}
      <section>
        <div className="mb-4 flex items-center justify-between"><h2 className="font-display text-2xl text-plum">Recent orders</h2><Link href="/account/orders" className="inline-flex items-center gap-1 text-sm font-semibold text-plum">All orders <ArrowRight className="size-4" /></Link></div>
        <OrderList orders={orders} />
      </section>
      {arafHandoffConfig() && (
        <section className="rounded-[1.5rem] bg-blush/60 p-6">
          <h2 className="font-display text-xl text-plum">Pay with ARAF</h2>
          <p className="mt-1 text-sm">Open your ARAF portal with this same account. No second password to create.</p>
          {/* Plain anchor, not <Link>: prefetching would mint a token on every page view. */}
          <Button asChild variant="outline" className="mt-3"><a href="/api/araf/handoff">Open ARAF portal <ArrowRight /></a></Button>
        </section>
      )}
      <section className="rounded-[1.5rem] bg-pistachio/60 p-6">
        <h2 className="font-display text-xl text-plum">Subscriptions</h2>
        <p className="mt-1 text-sm">{subs ? `You have ${subs} active subscription${subs > 1 ? "s" : ""}.` : "Never run out — set up a regular delivery."}</p>
        <Link href="/account/subscriptions" className="mt-3 inline-block text-sm font-semibold text-plum underline">Manage subscriptions</Link>
      </section>
    </div>
  );
}
