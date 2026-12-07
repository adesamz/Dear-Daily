import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { getAllActiveProducts, getProduct, getSiteSettings } from "@/lib/catalogue";
import { subscriptionActionAction } from "@/app/actions/account";
import { formatDate, humanize } from "@/lib/utils";
import { StatusBadge } from "@/components/common/status-badge";
import { ActionButton } from "@/components/common/action-button";
import { NewSubscription } from "@/components/account/new-subscription";

export const metadata = { title: "Subscriptions", robots: { index: false } };

export default async function SubscriptionsPage() {
  const viewer = await requireUser("/account/subscriptions");
  const sb = await createClient();
  const settings = await getSiteSettings();
  const [{ data: subs }, { data: customer }, all] = await Promise.all([
    sb.from("subscriptions").select("id, status, frequency, next_delivery_date, paused_until, billing_mode, delivery_address, subscription_items(quantity, product_variants(name, products!product_variants_product_id_fkey(name)))").eq("user_id", viewer.id).order("created_at", { ascending: false }),
    sb.from("customers").select("customer_addresses(id, label, street, city)").eq("user_id", viewer.id).maybeSingle(),
    getAllActiveProducts(),
  ]);
  const standard = all.filter((p) => p.product_type === "standard");
  const details = await Promise.all(standard.map((p) => getProduct(p.slug)));
  const options = details.filter((p) => p?.subscription_eligible).flatMap((p) => p!.variants.map((v) => ({ variant_id: v.id, label: `${p!.name} · ${v.name}`, price_minor: v.price_minor })));
  const addresses = (customer?.customer_addresses ?? []) as { id: string; label: string; street: string; city: string }[];
  return (
    <div className="space-y-8">
      <div>
        <h1 className="display-md">Subscriptions</h1>
        <p className="mt-2 text-sm text-ink-muted">We send a reminder with a secure payment link before each delivery. Nothing is charged automatically.</p>
      </div>
      {(subs ?? []).map((s) => {
        const items = s.subscription_items as unknown as { quantity: number; product_variants: { name: string; products: { name: string } } }[];
        return (
          <section key={s.id} className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-display text-xl text-plum">{humanize(s.frequency)} delivery</p>
              <StatusBadge status={s.status} />
            </div>
            <ul className="mt-3 text-sm">{items.map((i, n) => <li key={n}>{i.quantity} × {i.product_variants.products.name} · {i.product_variants.name}</li>)}</ul>
            {s.status !== "cancelled" && <p className="mt-3 text-sm text-ink-muted">Next delivery: {s.next_delivery_date ? formatDate(s.next_delivery_date) : "—"}</p>}
            {s.status !== "cancelled" && (
              <div className="mt-4 flex flex-wrap gap-2">
                {s.status === "active" && <ActionButton size="sm" variant="outline" action={subscriptionActionAction.bind(null, s.id, "skip")}>Skip next</ActionButton>}
                {s.status === "active" && <ActionButton size="sm" variant="outline" action={subscriptionActionAction.bind(null, s.id, "pause")}>Pause</ActionButton>}
                {s.status === "paused" && <ActionButton size="sm" action={subscriptionActionAction.bind(null, s.id, "resume")}>Resume</ActionButton>}
                <ActionButton size="sm" variant="ghost" confirm="Cancel this subscription?" action={subscriptionActionAction.bind(null, s.id, "cancel")}>Cancel</ActionButton>
              </div>
            )}
          </section>
        );
      })}
      {settings.commerce.subscriptions_enabled ? (
        <NewSubscription options={options} addresses={addresses} />
      ) : (
        <p className="text-ink-muted">New subscriptions aren&apos;t available right now.</p>
      )}
    </div>
  );
}
