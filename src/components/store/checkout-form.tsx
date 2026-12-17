"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Lock, Truck, Store, Info } from "lucide-react";
import { placeOrderAction, quoteCheckoutAction } from "@/app/actions/checkout";
import { useCart } from "./cart-context";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { describeError, type Quote } from "@/lib/cart-shared";
import type { ProviderId } from "@/lib/payments/types";
import { arafEligibility, arafIneligibilityMessage, SIGN_IN_FOR_ARAF_MESSAGE } from "@/lib/payments/araf/eligibility";

type Zone = { id: string; name: string; state: string; cities: string[] | null; fee_minor: number; free_delivery_threshold_minor: number | null; min_order_minor: number | null; lead_days: number; same_day_available: boolean; same_day_cutoff: string | null };
type Slot = { id: string; zone_id: string | null; label: string; start_time: string; end_time: string; days_of_week: number[]; cutoff_minutes: number };
type Pickup = { id: string; name: string; address: string | null; city: string | null; state: string | null; pickup_instructions: string | null };
type Payment = { id: ProviderId; name: string; description: string | null; min: number | null; max: number | null };

const phoneRe = /^(\+?234|0)[789][01]\d{8}$/;

const schema = z
  .object({
    full_name: z.string().trim().min(2, "Please enter your full name").max(120),
    email: z.string().trim().email("Please enter a valid email"),
    phone: z.string().trim().transform((v) => v.replace(/[\s()-]/g, "")).refine((v) => phoneRe.test(v), "Enter a valid Nigerian mobile number, e.g. 0803 123 4567"),
    method: z.enum(["delivery", "pickup"]),
    zone_id: z.string().optional(),
    street: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    landmark: z.string().max(160).optional(),
    delivery_date: z.string().optional(),
    slot_id: z.string().optional(),
    pickup_location_id: z.string().optional(),
    instructions: z.string().max(500).optional(),
    payment_method: z.string().min(1, "Choose a payment method"),
    save_address: z.boolean().optional(),
    marketing_consent: z.boolean().optional(),
    accept_terms: z.boolean().refine((v) => v, "Please accept the terms to continue"),
  })
  .superRefine((v, ctx) => {
    if (v.method === "delivery") {
      if (!v.zone_id) ctx.addIssue({ code: "custom", path: ["zone_id"], message: "Choose your delivery area" });
      if (!v.street || v.street.trim().length < 3) ctx.addIssue({ code: "custom", path: ["street"], message: "Enter your street address" });
      if (!v.city || v.city.trim().length < 2) ctx.addIssue({ code: "custom", path: ["city"], message: "Enter your city / area" });
      if (!v.state || v.state.trim().length < 2) ctx.addIssue({ code: "custom", path: ["state"], message: "Enter your state" });
    } else if (!v.pickup_location_id) {
      ctx.addIssue({ code: "custom", path: ["pickup_location_id"], message: "Choose a pickup location" });
    }
  });
type FormValues = z.input<typeof schema>;

function lagosDate(offsetDays: number) {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
function lagosMinutesNow() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  return Number(parts.find((p) => p.type === "hour")!.value) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
}
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

export function CheckoutForm(props: {
  signedIn: boolean;
  profile: { full_name: string; email: string; phone: string } | null;
  addresses: { id: string; label: string; street: string; city: string; state: string; landmark: string | null; zone_id: string | null }[];
  zones: Zone[];
  slots: Slot[];
  pickups: Pickup[];
  payments: Payment[];
  araf: { min: number | null; max: number | null; disclosure: string };
  initialQuote: Quote | null;
}) {
  const { zones, slots, pickups, payments, araf } = props;
  const { refresh } = useCart();
  const [idempotencyKey] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`));
  const [quote, setQuote] = useState<Quote | null>(props.initialQuote);
  const [quoting, startQuote] = useTransition();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const firstAddress = props.addresses[0];

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: props.profile?.full_name ?? "",
      email: props.profile?.email ?? "",
      phone: props.profile?.phone ?? "",
      method: zones.length ? "delivery" : "pickup",
      zone_id: firstAddress?.zone_id ?? "",
      street: firstAddress?.street ?? "",
      city: firstAddress?.city ?? "",
      state: firstAddress?.state ?? "Lagos",
      landmark: firstAddress?.landmark ?? "",
      delivery_date: "",
      slot_id: "",
      pickup_location_id: pickups[0]?.id ?? "",
      instructions: "",
      payment_method: payments[0]?.id ?? "",
      save_address: false,
      marketing_consent: false,
      accept_terms: false,
    },
  });
  const { register, handleSubmit, setValue, formState: { errors }, control } = form;
  const [method, zoneId, deliveryDate, slotId, paymentMethod, email] = useWatch({ control, name: ["method", "zone_id", "delivery_date", "slot_id", "payment_method", "email"] });
  const zone = zones.find((z) => z.id === zoneId);

  // Re-quote whenever fulfilment changes (delivery fee, free-delivery threshold, min order are computed server-side).
  useEffect(() => {
    const ful = method === "pickup" ? { method: "pickup", pickup_location_id: form.getValues("pickup_location_id") } : { method: "delivery", zone_id: zoneId || undefined };
    startQuote(async () => {
      const q = await quoteCheckoutAction(ful, email && email.includes("@") ? email : undefined);
      setQuote(q);
    });
    // email intentionally excluded: per-customer coupon limits are rechecked when the order is placed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, zoneId]);

  const dates = useMemo(() => {
    if (!zone) return [];
    const minLead = zone.same_day_available && (!zone.same_day_cutoff || lagosMinutesNow() < toMinutes(zone.same_day_cutoff)) ? 0 : Math.max(zone.lead_days, 1);
    return Array.from({ length: 14 }, (_, i) => lagosDate(minLead + i));
  }, [zone]);
  const zoneSlots = slots.filter((s) => !s.zone_id || s.zone_id === zoneId);
  const daySlots = deliveryDate
    ? zoneSlots.filter((s) => s.days_of_week.includes(dow(deliveryDate)) && (deliveryDate !== lagosDate(0) || lagosMinutesNow() + s.cutoff_minutes <= toMinutes(s.start_time)))
    : [];
  const needsSlot = method === "delivery" && zoneSlots.length > 0;

  useEffect(() => {
    if (slotId && !daySlots.some((s) => s.id === slotId)) setValue("slot_id", "");
  }, [deliveryDate, zoneId]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = quote?.total_minor ?? 0;
  const paymentEligible = (p: Payment) => {
    if (p.min !== null && total < p.min) return `Available on orders from ${formatMoney(p.min)}`;
    if (p.max !== null && total > p.max) return `Available on orders up to ${formatMoney(p.max)}`;
    if (p.id === "araf") {
      if (!props.signedIn) return SIGN_IN_FOR_ARAF_MESSAGE;
      if (araf.min !== null && total < araf.min) return `Available on orders from ${formatMoney(araf.min)}`;
      if (araf.max !== null && total > araf.max) return `Available on orders up to ${formatMoney(araf.max)}`;
      if (quote?.lines.some((l) => !l.araf_eligible)) return "Some items in your cart aren't eligible";
      if (quote) {
        const eligibility = arafEligibility({
          itemsTotalMinor: quote.subtotal_minor,
          deliveryFeeMinor: quote.delivery_fee_minor ?? 0,
          taxMinor: quote.tax_minor,
          discountMinor: quote.discount_minor,
          totalMinor: quote.total_minor,
        });
        if (!eligibility.eligible) return arafIneligibilityMessage(eligibility.reasons);
      }
    }
    return null;
  };

  async function onSubmit(v: FormValues) {
    setServerError(null);
    if (needsSlot && (!v.delivery_date || !v.slot_id)) {
      if (!v.delivery_date) form.setError("delivery_date", { message: "Choose a delivery date" });
      if (!v.slot_id) form.setError("slot_id", { message: "Choose a delivery time" });
      return;
    }
    const chosen = payments.find((p) => p.id === v.payment_method);
    if (!chosen || paymentEligible(chosen)) {
      form.setError("payment_method", { message: "Choose an available payment method" });
      return;
    }
    // ARAF financing starts in the ARAF customer portal (not the old direct BVN checkout flow).
    if (v.payment_method === "araf") {
      if (!props.signedIn) {
        window.location.assign("/login?next=/checkout");
        return;
      }
      const arafLoginUrl = process.env.NEXT_PUBLIC_ARAF_CUSTOMER_LOGIN_URL;
      if (!arafLoginUrl) {
        setServerError("Pay with ARAF is not available right now.");
        return;
      }
      const destination = new URL(arafLoginUrl);
      destination.searchParams.set("return_to", `${window.location.origin}/checkout`);
      window.location.assign(destination.toString());
      return;
    }
    setSubmitting(true);
    try {
      const res = await placeOrderAction({
        idempotencyKey,
        customer: { full_name: v.full_name, email: v.email, phone: v.phone },
        fulfilment:
          v.method === "delivery"
            ? { method: "delivery", zone_id: v.zone_id!, delivery_date: v.delivery_date || null, slot_id: v.slot_id || null, address: { street: v.street!, city: v.city!, state: v.state!, landmark: v.landmark }, instructions: v.instructions }
            : { method: "pickup", pickup_location_id: v.pickup_location_id!, instructions: v.instructions },
        payment_method: v.payment_method as ProviderId,
        save_address: v.save_address,
        marketing_consent: v.marketing_consent,
        accept_terms: true,
      });
      if (!res.ok) {
        setServerError(res.error);
        for (const [path, msg] of Object.entries(res.fieldErrors ?? {})) {
          const key = path.split(".").pop() as keyof FormValues;
          form.setError(key, { message: msg });
        }
        await refresh();
        setSubmitting(false);
        return;
      }
      await refresh();
      window.location.assign(res.redirect);
    } catch {
      setServerError("Something went wrong. Your card has not been charged. Please try again.");
      setSubmitting(false);
    }
  }

  const err = (k: keyof FormValues) => errors[k]?.message as string | undefined;
  const aria = (k: keyof FormValues) => ({ "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `${k}-error` : undefined });

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-10 lg:grid-cols-[1.5fr_1fr] lg:items-start">
      <div className="space-y-8">
        {/* 1. Contact */}
        <section className="rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-8" aria-labelledby="s1">
          <h2 id="s1" className="font-display text-2xl text-plum"><span className="mr-2 text-berry-700">1</span>Your details</h2>
          {!props.signedIn && (
            <p className="mt-2 text-sm text-ink-muted">Have an account? <Link className="font-semibold text-plum underline" href="/login?next=/checkout">Sign in</Link> for faster checkout — or continue as a guest.</p>
          )}
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <Field label="Full name" htmlFor="full_name" error={err("full_name")} className="sm:col-span-2"><Input id="full_name" autoComplete="name" {...register("full_name")} {...aria("full_name")} /></Field>
            <Field label="Email" htmlFor="email" error={err("email")} hint="We'll send your receipt and updates here"><Input id="email" type="email" autoComplete="email" {...register("email")} {...aria("email")} /></Field>
            <Field label="Mobile number" htmlFor="phone" error={err("phone")} hint="For delivery updates"><Input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" {...register("phone")} {...aria("phone")} /></Field>
          </div>
        </section>

        {/* 2. Fulfilment */}
        <section className="rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-8" aria-labelledby="s2">
          <h2 id="s2" className="font-display text-2xl text-plum"><span className="mr-2 text-berry-700">2</span>Delivery</h2>
          <div className="mt-6 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Delivery method">
            {([["delivery", "Deliver to me", Truck, zones.length > 0], ["pickup", "Pick up", Store, pickups.length > 0]] as const).map(([val, label, Icon, available]) => (
              <label key={val} className={cn("flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition", method === val ? "border-plum bg-plum/[0.04] ring-1 ring-plum" : "border-border-strong", !available && "pointer-events-none opacity-50")}>
                <input type="radio" value={val} className="sr-only" disabled={!available} {...register("method")} />
                <Icon className="size-5 text-plum" aria-hidden />
                <span className="font-semibold text-plum">{label}</span>
              </label>
            ))}
          </div>

          {method === "delivery" ? (
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              {props.addresses.length > 0 && (
                <Field label="Saved addresses" htmlFor="saved" className="sm:col-span-2">
                  <Select id="saved" defaultValue={firstAddress?.id} onChange={(e) => {
                    const a = props.addresses.find((x) => x.id === e.target.value);
                    if (a) { setValue("street", a.street); setValue("city", a.city); setValue("state", a.state); setValue("landmark", a.landmark ?? ""); if (a.zone_id) setValue("zone_id", a.zone_id); }
                  }}>
                    {props.addresses.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.street}, {a.city}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="Delivery area" htmlFor="zone_id" error={err("zone_id")} className="sm:col-span-2">
                <Select id="zone_id" {...register("zone_id")} {...aria("zone_id")}>
                  <option value="">Select your area…</option>
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.name} — {z.fee_minor === 0 ? "free" : formatMoney(z.fee_minor)}</option>)}
                </Select>
              </Field>
              {zone?.cities?.length ? <p className="-mt-3 text-xs text-ink-muted sm:col-span-2">Covers: {zone.cities.join(", ")}</p> : null}
              <Field label="Street address" htmlFor="street" error={err("street")} className="sm:col-span-2"><Input id="street" autoComplete="street-address" {...register("street")} {...aria("street")} /></Field>
              <Field label="City / area" htmlFor="city" error={err("city")}><Input id="city" autoComplete="address-level2" {...register("city")} {...aria("city")} /></Field>
              <Field label="State" htmlFor="state" error={err("state")}><Input id="state" autoComplete="address-level1" {...register("state")} {...aria("state")} /></Field>
              <Field label="Nearest landmark (optional)" htmlFor="landmark" className="sm:col-span-2"><Input id="landmark" {...register("landmark")} /></Field>
              {zone && zoneSlots.length > 0 && (
                <>
                  <Field label="Delivery date" htmlFor="delivery_date" error={err("delivery_date")}>
                    <Select id="delivery_date" {...register("delivery_date")} {...aria("delivery_date")}>
                      <option value="">Choose a date…</option>
                      {dates.filter((d) => zoneSlots.some((s) => s.days_of_week.includes(dow(d)))).map((d) => (
                        <option key={d} value={d}>{new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}{d === lagosDate(0) ? " (today)" : ""}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Time" htmlFor="slot_id" error={err("slot_id")}>
                    <Select id="slot_id" disabled={!deliveryDate} {...register("slot_id")} {...aria("slot_id")}>
                      <option value="">{deliveryDate ? (daySlots.length ? "Choose a time…" : "No times left — pick another day") : "Pick a date first"}</option>
                      {daySlots.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </Select>
                  </Field>
                </>
              )}
              {props.signedIn && (
                <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="size-4 accent-berry" {...register("save_address")} /> Save this address to my account</label>
              )}
            </div>
          ) : (
            <fieldset className="mt-6 space-y-3">
              <legend className="sr-only">Pickup location</legend>
              {pickups.map((p) => (
                <label key={p.id} className="flex cursor-pointer gap-3 rounded-2xl border border-border-strong p-4 has-[:checked]:border-plum has-[:checked]:ring-1 has-[:checked]:ring-plum">
                  <input type="radio" value={p.id} className="mt-1 accent-berry" {...register("pickup_location_id")} />
                  <span>
                    <span className="block font-semibold text-plum">{p.name}</span>
                    <span className="block text-sm text-ink-muted">{[p.address, p.city, p.state].filter(Boolean).join(", ")}</span>
                    {p.pickup_instructions && <span className="mt-1 block text-sm">{p.pickup_instructions}</span>}
                  </span>
                </label>
              ))}
              {err("pickup_location_id") && <p role="alert" className="text-sm text-[var(--color-danger)]">{err("pickup_location_id")}</p>}
            </fieldset>
          )}
          <Field label={method === "delivery" ? "Delivery instructions (optional)" : "Notes (optional)"} htmlFor="instructions" className="mt-5">
            <Textarea id="instructions" rows={2} maxLength={500} {...register("instructions")} />
          </Field>
        </section>

        {/* 3. Payment */}
        <section className="rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-8" aria-labelledby="s3">
          <h2 id="s3" className="font-display text-2xl text-plum"><span className="mr-2 text-berry-700">3</span>Payment</h2>
          {payments.length === 0 ? (
            <p className="mt-4 rounded-xl bg-[#fdf1d8] p-4 text-sm text-[var(--color-warning)]">Online payment isn&apos;t available at the moment. Please contact us to complete your order.</p>
          ) : (
            <fieldset className="mt-6 space-y-3">
              <legend className="sr-only">Payment method</legend>
              {payments.map((p) => {
                const reason = paymentEligible(p);
                return (
                  <label key={p.id} className={cn("flex cursor-pointer gap-3 rounded-2xl border border-border-strong p-4 has-[:checked]:border-plum has-[:checked]:ring-1 has-[:checked]:ring-plum", reason && "cursor-not-allowed opacity-60")}>
                    <input type="radio" value={p.id} disabled={Boolean(reason)} className="mt-1 accent-berry" {...register("payment_method")} />
                    <span>
                      <span className="block font-semibold text-plum">{p.name}</span>
                      {p.description && <span className="block text-sm text-ink-muted">{p.description}</span>}
                      {reason && <span className="mt-1 block text-xs font-semibold text-[var(--color-warning)]">{reason}</span>}
                    </span>
                  </label>
                );
              })}
              {err("payment_method") && <p role="alert" className="text-sm text-[var(--color-danger)]">{err("payment_method")}</p>}
            </fieldset>
          )}
          {payments.length > 0 && (
            <p className="mt-4 flex justify-between border-t border-border pt-4 text-sm font-semibold text-plum">
              <span>Total to pay (including delivery, tax and discounts)</span>
              <span className="tabular-nums">{formatMoney(total)}</span>
            </p>
          )}
          {paymentMethod === "araf" && (
            <div className="mt-4 flex gap-3 rounded-2xl bg-pistachio/50 p-4 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-plum" aria-hidden />
              <p>{araf.disclosure || "Pay with ARAF is provided by ARAF, subject to its eligibility checks and terms. Approval is not guaranteed. Your order is confirmed only after ARAF settles the payment."}</p>
            </div>
          )}
          {paymentMethod === "bank_transfer" && (
            <p className="mt-4 rounded-2xl bg-blush/60 p-4 text-sm">You&apos;ll see our bank details after placing your order. Your items are held while we wait for the transfer, and the order is confirmed once funds are verified in our account.</p>
          )}
        </section>
      </div>

      {/* Summary */}
      <aside className="space-y-5 rounded-[2rem] bg-white p-6 ring-1 ring-border lg:sticky lg:top-28" aria-label="Order summary">
        <h2 className="font-display text-2xl text-plum">Order summary</h2>
        <ul className="divide-y divide-border">
          {quote?.lines.map((l) => (
            <li key={`${l.variant_id}-${JSON.stringify(l.options ?? {})}`} className="flex items-center gap-3 py-3">
              <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-blush">
                {l.image_url && <Image src={l.image_url} alt="" fill sizes="56px" className="object-cover" />}
                <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-plum text-[10px] font-bold text-white">{l.quantity}</span>
              </span>
              <span className="min-w-0 flex-1 text-sm"><span className="block font-semibold text-plum">{l.product_name}</span><span className="text-ink-muted">{l.variant_name}</span></span>
              <span className="text-sm font-semibold tabular-nums">{formatMoney(l.line_total_minor)}</span>
            </li>
          ))}
        </ul>
        {quote && (
          <dl className={cn("space-y-2 text-sm transition-opacity", quoting && "opacity-60")} aria-busy={quoting}>
            <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatMoney(quote.subtotal_minor)}</dd></div>
            {quote.discount_minor > 0 && <div className="flex justify-between text-sage"><dt>Discount {quote.coupon?.code && `(${quote.coupon.code})`}</dt><dd className="tabular-nums">−{formatMoney(quote.discount_minor)}</dd></div>}
            <div className="flex justify-between"><dt>{method === "pickup" ? "Pickup" : "Delivery"}</dt><dd className="tabular-nums">{quote.delivery_fee_minor === null ? "Choose an area" : quote.delivery_fee_minor === 0 ? "Free" : formatMoney(quote.delivery_fee_minor)}</dd></div>
            {quote.tax_minor > 0 && <div className="flex justify-between"><dt>{quote.tax_label ?? "Tax"}</dt><dd className="tabular-nums">{formatMoney(quote.tax_minor)}</dd></div>}
            <div className="flex justify-between border-t border-border pt-3 text-lg font-semibold text-plum"><dt>Total</dt><dd className="tabular-nums">{formatMoney(quote.total_minor)}</dd></div>
            {quote.tax_included_minor > 0 && <p className="text-xs text-ink-muted">Includes {formatMoney(quote.tax_included_minor)} {quote.tax_label}.</p>}
          </dl>
        )}
        {quote?.errors.map((e, i) => <p key={i} role="alert" className="rounded-xl bg-[#fde8e6] p-3 text-sm text-[var(--color-danger)]">{describeError(e.code)}{e.min_order_minor ? ` Minimum ${formatMoney(e.min_order_minor)}.` : ""}</p>)}
        {quote?.requires_cold_chain && <p className="text-xs text-ink-muted">Packed chilled with ice packs for delivery.</p>}

        <div className="space-y-3 border-t border-border pt-4 text-sm">
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 size-4 accent-berry" {...register("accept_terms")} {...aria("accept_terms")} /> <span>I agree to the <Link className="underline" href="/terms" target="_blank">terms</Link>, <Link className="underline" href="/refund-policy" target="_blank">refund policy</Link> and <Link className="underline" href="/privacy" target="_blank">privacy policy</Link>.</span></label>
          {err("accept_terms") && <p id="accept_terms-error" role="alert" className="text-sm text-[var(--color-danger)]">{err("accept_terms")}</p>}
          <label className="flex items-start gap-2 text-ink-muted"><input type="checkbox" className="mt-0.5 size-4 accent-berry" {...register("marketing_consent")} /> Send me news and offers by email (optional).</label>
        </div>
        {serverError && <p role="alert" className="rounded-xl bg-[#fde8e6] p-3 text-sm text-[var(--color-danger)]">{serverError}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={submitting || !quote || quote.errors.length > 0 || payments.length === 0}>
          <Lock /> {submitting ? "Placing your order…" : `Place order${quote ? ` · ${formatMoney(quote.total_minor)}` : ""}`}
        </Button>
        <p className="text-center text-xs text-ink-muted">Totals are recalculated securely on our server. Card details are entered on the payment provider&apos;s page — we never see or store them.</p>
      </aside>
    </form>
  );
}
