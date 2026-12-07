"use client";

import Link from "next/link";
import { useState } from "react";
import { Tag, X } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { useCart } from "./cart-context";

export function FreeDeliveryProgress({ remaining, threshold }: { remaining: number | null; threshold: number | null }) {
  // Only shown when a real free-delivery threshold is configured for the chosen zone.
  if (threshold === null || remaining === null) return null;
  const pct = Math.min(100, Math.round(((threshold - remaining) / threshold) * 100));
  return (
    <div className="rounded-2xl bg-pistachio/60 p-4">
      <p className="text-sm font-medium text-plum">
        {remaining > 0 ? (
          <>
            You&apos;re <strong>{formatMoney(remaining)}</strong> away from free delivery.
          </>
        ) : (
          <>You&apos;ve unlocked free delivery.</>
        )}
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to free delivery">
        <div className="h-full rounded-full bg-sage transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function CouponForm() {
  const { cart, applyCoupon, pending } = useCart();
  const [code, setCode] = useState("");
  const applied = cart?.coupon_code;
  if (applied) {
    const valid = cart?.quote?.coupon?.valid;
    return (
      <div className="flex items-center justify-between rounded-xl border border-dashed border-border-strong px-3 py-2 text-sm">
        <span className="inline-flex items-center gap-2 font-semibold text-plum">
          <Tag className="size-4" /> {applied}
          {!valid && <span className="font-normal text-[var(--color-danger)]">— not applied</span>}
        </span>
        <button type="button" onClick={() => applyCoupon(null)} className="text-ink-muted hover:text-plum" aria-label="Remove promo code">
          <X className="size-4" />
        </button>
      </div>
    );
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (code.trim() && (await applyCoupon(code.trim()))) setCode("");
      }}
    >
      <label htmlFor="promo" className="sr-only">
        Promo code
      </label>
      <input id="promo" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Promo code" className="field h-11 flex-1 py-0 uppercase" autoComplete="off" maxLength={32} />
      <Button type="submit" variant="outline" disabled={pending || !code.trim()}>
        Apply
      </Button>
    </form>
  );
}

export function Totals({ showDeliveryNote = true }: { showDeliveryNote?: boolean }) {
  const { cart } = useCart();
  const q = cart?.quote;
  if (!q) return null;
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between">
        <dt>Subtotal</dt>
        <dd className="tabular-nums">{formatMoney(q.subtotal_minor)}</dd>
      </div>
      {q.discount_minor > 0 && (
        <div className="flex justify-between text-sage">
          <dt>Discount{q.coupon?.code ? ` (${q.coupon.code})` : ""}</dt>
          <dd className="tabular-nums">−{formatMoney(q.discount_minor)}</dd>
        </div>
      )}
      <div className="flex justify-between text-ink-muted">
        <dt>Delivery</dt>
        <dd>{q.delivery_fee_minor === null ? (showDeliveryNote ? "Calculated at checkout" : "—") : q.delivery_fee_minor === 0 ? "Free" : formatMoney(q.delivery_fee_minor)}</dd>
      </div>
      {q.tax_minor > 0 && (
        <div className="flex justify-between">
          <dt>{q.tax_label ?? "Tax"}</dt>
          <dd className="tabular-nums">{formatMoney(q.tax_minor)}</dd>
        </div>
      )}
      <div className="flex justify-between border-t border-border pt-3 text-base font-semibold text-plum">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatMoney(q.total_minor)}</dd>
      </div>
      {q.tax_included_minor > 0 && <p className="text-xs text-ink-muted">Includes {formatMoney(q.tax_included_minor)} {q.tax_label}.</p>}
    </dl>
  );
}

export function CheckoutButton({ onNavigate }: { onNavigate?: () => void }) {
  const { cart } = useCart();
  const blocked = !cart?.quote || cart.quote.errors.length > 0;
  return blocked ? (
    <Button size="lg" className="w-full" disabled>
      {cart?.quote?.errors.length ? "Review your cart to continue" : "Checkout"}
    </Button>
  ) : (
    <Button asChild size="lg" className="w-full">
      <Link href="/checkout" onClick={onNavigate}>
        Checkout securely
      </Link>
    </Button>
  );
}
