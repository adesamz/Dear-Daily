"use client";

import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Minus, Plus, Trash2, Bookmark } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { describeError, type CartView, type QuoteLine } from "@/lib/cart-shared";
import { useCart } from "./cart-context";

function sameOptions(a: unknown, b: unknown) {
  const sel = (x: unknown) =>
    JSON.stringify(((x as { selections?: { variant_id: string; quantity: number }[] })?.selections ?? []).slice().sort((p, q) => p.variant_id.localeCompare(q.variant_id)));
  return sel(a) === sel(b);
}

export function lineFor(cart: CartView, item: CartView["items"][number]): QuoteLine | undefined {
  return cart.quote?.lines.find((l) => l.variant_id === item.variant_id && sameOptions(l.options, item.options));
}

export function QuantityStepper({ value, onChange, disabled, label }: { value: number; onChange: (n: number) => void; disabled?: boolean; label: string }) {
  return (
    <div className="inline-flex items-center rounded-full border border-border-strong bg-white" role="group" aria-label={`Quantity for ${label}`}>
      <button type="button" className="grid size-9 place-items-center rounded-full text-plum hover:bg-plum/5 disabled:opacity-40" onClick={() => onChange(value - 1)} disabled={disabled} aria-label="Decrease quantity">
        <Minus className="size-3.5" />
      </button>
      <span className="w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" className="grid size-9 place-items-center rounded-full text-plum hover:bg-plum/5 disabled:opacity-40" onClick={() => onChange(value + 1)} disabled={disabled || value >= 99} aria-label="Increase quantity">
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

export function CartLines({ compact = false }: { compact?: boolean }) {
  const { cart, update, remove, saveForLater, pending, setOpen } = useCart();
  const reduce = useReducedMotion();
  if (!cart) return null;
  const errorsFor = (variantId: string) => cart.quote?.errors.filter((e) => e.variant_id === variantId) ?? [];

  return (
    <ul className="divide-y divide-border">
      <AnimatePresence initial={false}>
        {cart.items.map((item) => {
          const line = lineFor(cart, item);
          const errs = errorsFor(item.variant_id);
          const name = line?.product_name ?? item.product_name ?? "Item";
          return (
            <motion.li
              key={item.id}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
              transition={{ duration: 0.25 }}
              className="flex gap-4 py-4"
            >
              <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-blush sm:size-24">
                {line?.image_url && <Image src={line.image_url} alt="" fill sizes="96px" className="object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {line ? (
                      <Link href={`/products/${line.product_slug}`} onClick={() => setOpen(false)} className="font-display text-lg leading-tight text-plum hover:underline">
                        {name}
                      </Link>
                    ) : (
                      <p className="font-display text-lg leading-tight text-plum">{name}</p>
                    )}
                    <p className="text-sm text-ink-muted">{line?.variant_name ?? item.variant_name}</p>
                    {item.options?.selections?.length ? (
                      <p className="mt-1 text-xs text-ink-muted">{item.options.selections.length} flavour selection{item.options.selections.length > 1 ? "s" : ""}</p>
                    ) : null}
                  </div>
                  <p className="font-semibold tabular-nums text-plum">{line ? formatMoney(line.line_total_minor) : "—"}</p>
                </div>
                {errs.map((e, i) => (
                  <p key={i} className="mt-1 text-sm text-[var(--color-danger)]" role="alert">
                    {describeError(e.code)}
                    {e.available !== undefined ? ` Only ${e.available} available.` : ""}
                  </p>
                ))}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <QuantityStepper value={item.quantity} label={name} disabled={pending} onChange={(n) => update(item.id, n)} />
                  {!compact && (
                    <button type="button" onClick={() => saveForLater(item.id)} disabled={pending} className="inline-flex items-center gap-1 text-sm text-plum hover:underline">
                      <Bookmark className="size-3.5" /> Save for later
                    </button>
                  )}
                  <button type="button" onClick={() => remove(item.id)} disabled={pending} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-[var(--color-danger)]" aria-label={`Remove ${name}`}>
                    <Trash2 className="size-3.5" /> Remove
                  </button>
                </div>
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
