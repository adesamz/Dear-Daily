"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useCart } from "./cart-context";
import { CartLines } from "./cart-lines";
import { CheckoutButton, CouponForm, FreeDeliveryProgress, Totals } from "./cart-summary";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function CartPageClient() {
  const { cart, loading, saveForLater, remove, pending } = useCart();
  if (loading) return <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr]"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  const empty = !cart || cart.items.length === 0;
  return (
    <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr] lg:items-start">
      <div>
        {empty ? (
          <div className="rounded-[2rem] bg-white p-12 text-center ring-1 ring-border">
            <ShoppingBag className="mx-auto size-10 text-berry" aria-hidden />
            <p className="mt-4 font-display text-2xl text-plum">Your cart is empty</p>
            <p className="mt-2 text-ink-muted">Something creamy is waiting for you.</p>
            <Button asChild className="mt-6"><Link href="/shop">Start shopping</Link></Button>
          </div>
        ) : (
          <div className="rounded-[2rem] bg-white px-5 ring-1 ring-border sm:px-8"><CartLines /></div>
        )}
        {cart && cart.saved.length > 0 && (
          <section className="mt-10" aria-labelledby="saved-h">
            <h2 id="saved-h" className="display-md mb-4">Saved for later</h2>
            <ul className="divide-y divide-border rounded-[1.5rem] bg-white px-5 ring-1 ring-border">
              {cart.saved.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <span><span className="font-semibold text-plum">{s.product_name}</span> <span className="text-sm text-ink-muted">· {s.variant_name} × {s.quantity}</span></span>
                  <span className="flex gap-3">
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => saveForLater(s.id)}>Move to cart</Button>
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => remove(s.id)}>Remove</Button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {!empty && cart?.quote && (
        <aside className="space-y-5 rounded-[2rem] bg-white p-6 ring-1 ring-border lg:sticky lg:top-28" aria-label="Order summary">
          <h2 className="font-display text-2xl text-plum">Summary</h2>
          <FreeDeliveryProgress remaining={cart.quote.free_delivery_remaining_minor} threshold={cart.quote.free_delivery_threshold_minor} />
          <CouponForm />
          <Totals />
          <CheckoutButton />
          <p className="text-center text-xs text-ink-muted">Prices and stock are confirmed when you place your order.</p>
        </aside>
      )}
    </div>
  );
}
