"use client";

import { useMemo, useState } from "react";
import { Minus, Plus, ShoppingBag, Check } from "lucide-react";
import { useCart } from "./cart-context";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/ui/price";
import { QuantityStepper } from "./cart-lines";
import { cn } from "@/lib/utils";
import type { Variant } from "@/lib/catalogue";

export type PickOption = { variant_id: string; label: string; image_url: string | null };

export function PurchasePanel({
  productName,
  variants,
  availability,
  minQty,
  maxQty,
  pick,
}: {
  productName: string;
  variants: Variant[];
  availability?: Record<string, number>;
  minQty: number;
  maxQty: number | null;
  pick?: { count: number; options: PickOption[] };
}) {
  const { add, pending } = useCart();
  const [variantId, setVariantId] = useState(variants[0]?.id);
  const [qty, setQty] = useState(Math.max(1, minQty));
  const [picks, setPicks] = useState<Record<string, number>>({});
  const variant = variants.find((v) => v.id === variantId) ?? variants[0];
  const stock = availability && variant ? availability[variant.id] : undefined;
  const soldOut = stock !== undefined && stock <= 0;
  const picked = useMemo(() => Object.values(picks).reduce((a, b) => a + b, 0), [picks]);
  const pickComplete = !pick || picked === pick.count;
  const limit = Math.min(maxQty ?? 99, stock ?? 99);

  function bump(id: string, delta: number) {
    setPicks((p) => {
      const n = Math.max(0, (p[id] ?? 0) + delta);
      if (delta > 0 && pick && picked >= pick.count) return p;
      const next = { ...p, [id]: n };
      if (!n) delete next[id];
      return next;
    });
  }

  async function onAdd() {
    if (!variant) return;
    const options = pick ? { selections: Object.entries(picks).map(([variant_id, quantity]) => ({ variant_id, quantity })) } : undefined;
    const ok = await add(variant.id, qty, options, productName);
    if (ok && pick) setPicks({});
  }

  return (
    <div className="space-y-6">
      {variant && <Price size="lg" amount={variant.price_minor} compareAt={variant.compare_at_price_minor} />}

      {variants.length > 1 && (
        <fieldset>
          <legend className="label">Size</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
            {variants.map((v) => {
              const out = availability ? (availability[v.id] ?? 0) <= 0 : false;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={v.id === variantId}
                  onClick={() => setVariantId(v.id)}
                  className={cn(
                    "min-h-11 rounded-full border px-5 text-sm font-semibold transition",
                    v.id === variantId ? "border-plum bg-plum text-white" : "border-border-strong bg-white text-plum hover:border-plum",
                    out && "opacity-60",
                  )}
                >
                  {v.name}
                  {out && <span className="sr-only"> (sold out)</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {pick && (
        <fieldset className="rounded-[1.5rem] bg-white p-5 ring-1 ring-border">
          <legend className="sr-only">Choose your items</legend>
          <div className="mb-4 flex items-center justify-between">
            <p className="font-display text-xl text-plum">Pick {pick.count}</p>
            <p className={cn("text-sm font-semibold", pickComplete ? "text-[var(--color-success)]" : "text-ink-muted")} aria-live="polite">
              {picked} of {pick.count} chosen {pickComplete && <Check className="inline size-4" />}
            </p>
          </div>
          <ul className="divide-y divide-border">
            {pick.options.map((o) => (
              <li key={o.variant_id} className="flex items-center justify-between gap-3 py-3">
                <span className="text-sm">{o.label}</span>
                <span className="flex items-center gap-2">
                  <button type="button" className="grid size-9 place-items-center rounded-full border border-border-strong disabled:opacity-40" onClick={() => bump(o.variant_id, -1)} disabled={!picks[o.variant_id]} aria-label={`Remove one ${o.label}`}><Minus className="size-4" /></button>
                  <span className="w-5 text-center tabular-nums" aria-label={`${o.label} quantity`}>{picks[o.variant_id] ?? 0}</span>
                  <button type="button" className="grid size-9 place-items-center rounded-full border border-border-strong disabled:opacity-40" onClick={() => bump(o.variant_id, 1)} disabled={picked >= pick.count} aria-label={`Add one ${o.label}`}><Plus className="size-4" /></button>
                </span>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <QuantityStepper value={qty} onChange={(n) => setQty(Math.max(Math.max(1, minQty), Math.min(limit || 1, n)))} label={`${productName} quantity`} disabled={soldOut} />
        <Button size="lg" className="flex-1" onClick={onAdd} disabled={pending || soldOut || !pickComplete || !variant}>
          <ShoppingBag /> {soldOut ? "Sold out" : !pickComplete ? `Choose ${pick!.count - picked} more` : "Add to cart"}
        </Button>
      </div>
      <p className="text-sm text-ink-muted" aria-live="polite">
        {availability === undefined
          ? "Checking availability…"
          : soldOut
            ? "Currently sold out — check back soon."
            : stock !== undefined && stock < 10
              ? `Only ${stock} left`
              : "In stock, packed cold"}
        {minQty > 1 && ` · Minimum order ${minQty}`}
      </p>
    </div>
  );
}
