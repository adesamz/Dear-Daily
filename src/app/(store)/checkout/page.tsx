import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import Link from "next/link";
import { getViewer } from "@/lib/auth";
import { getDeliveryOptions, getPaymentMethods, getSiteSettings } from "@/lib/catalogue";
import { getCart } from "@/lib/cart";
import { createAdminClient } from "@/lib/supabase/admin";
import { providerReady } from "@/lib/payments/service";
import type { ProviderId } from "@/lib/payments/types";
import { CheckoutForm } from "@/components/store/checkout-form";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

async function CheckoutLoader() {
  await connection();
  const [viewer, cart, delivery, methods, settings] = await Promise.all([getViewer(), getCart(), getDeliveryOptions(), getPaymentMethods(), getSiteSettings()]);
  if (!cart.items.length) {
    return (
      <div className="rounded-[2rem] bg-white p-12 text-center ring-1 ring-border">
        <p className="font-display text-2xl text-plum">Your cart is empty</p>
        <Button asChild className="mt-6"><Link href="/shop">Continue shopping</Link></Button>
      </div>
    );
  }
  if (!viewer && !settings.commerce.guest_checkout) redirect("/login?next=/checkout");

  let profile: { full_name: string; email: string; phone: string } | null = null;
  let addresses: { id: string; label: string; street: string; city: string; state: string; landmark: string | null; zone_id: string | null }[] = [];
  if (viewer) {
    const { data: customer } = await createAdminClient()
      .from("customers")
      .select("full_name, email, phone, customer_addresses(id, label, street, city, state, landmark, zone_id, is_default)")
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (customer) {
      profile = { full_name: customer.full_name ?? "", email: customer.email ?? viewer.email ?? "", phone: customer.phone ?? "" };
      addresses = ((customer.customer_addresses ?? []) as (typeof addresses[number] & { is_default: boolean })[]).sort((a, b) => Number(b.is_default) - Number(a.is_default));
    } else profile = { full_name: "", email: viewer.email ?? "", phone: "" };
  }

  const payments = methods
    .filter((m) => providerReady(m.id as ProviderId))
    .filter((m) => m.id !== "araf" || settings.araf.display)
    .map((m) => ({ id: m.id as ProviderId, name: m.display_name, description: m.description, min: m.min_order_minor, max: m.max_order_minor }));

  return (
    <CheckoutForm
      signedIn={Boolean(viewer)}
      profile={profile}
      addresses={addresses}
      zones={delivery.zones}
      slots={delivery.slots}
      pickups={delivery.pickups}
      payments={payments}
      araf={{ min: settings.araf.min_order_minor, max: settings.araf.max_order_minor, disclosure: settings.araf.disclosure }}
      initialQuote={cart.quote}
    />
  );
}

export default function CheckoutPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="display-lg mb-10">Checkout</h1>
      <Suspense fallback={<div className="grid gap-10 lg:grid-cols-[1.5fr_1fr]"><Skeleton className="h-[40rem]" /><Skeleton className="h-80" /></div>}>
        <CheckoutLoader />
      </Suspense>
    </div>
  );
}
