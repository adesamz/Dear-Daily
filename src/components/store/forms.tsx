"use client";

import { useActionState } from "react";
import { submitCorporateApplication, submitSupportRequest } from "@/app/actions/public";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";

function Status({ state }: { state: { ok: boolean; message: string } | null }) {
  if (!state) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={state.ok ? "rounded-xl bg-sage-100 p-4 text-[var(--color-success)]" : "text-sm text-[var(--color-danger)]"}>
      {state.message}
    </p>
  );
}

export function ContactForm() {
  const [state, action, pending] = useActionState(submitSupportRequest, null);
  if (state?.ok) return <Status state={state} />;
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      <Field label="Name" htmlFor="c-name"><Input id="c-name" name="name" required autoComplete="name" /></Field>
      <Field label="Email" htmlFor="c-email"><Input id="c-email" name="email" type="email" required autoComplete="email" /></Field>
      <Field label="Phone (optional)" htmlFor="c-phone"><Input id="c-phone" name="phone" type="tel" autoComplete="tel" /></Field>
      <Field label="Order number (optional)" htmlFor="c-order"><Input id="c-order" name="order_number" placeholder="CUL-1001" /></Field>
      <Field label="Topic" htmlFor="c-topic" className="sm:col-span-2">
        <Select id="c-topic" name="topic" defaultValue="general">
          <option value="general">General question</option>
          <option value="order">An order</option>
          <option value="delivery">Delivery</option>
          <option value="payment">Payment</option>
          <option value="refund">Refund</option>
          <option value="product">Product</option>
          <option value="account">My account</option>
          <option value="data_request">Data / privacy request</option>
        </Select>
      </Field>
      <Field label="Message" htmlFor="c-msg" className="sm:col-span-2"><Textarea id="c-msg" name="message" required minLength={5} rows={5} /></Field>
      <div className="sm:col-span-2 space-y-3">
        <Status state={state} />
        <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send message"}</Button>
      </div>
    </form>
  );
}

export function CorporateForm() {
  const [state, action, pending] = useActionState(submitCorporateApplication, null);
  if (state?.ok) return <Status state={state} />;
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      <Field label="Company name" htmlFor="b-co"><Input id="b-co" name="company_name" required autoComplete="organization" /></Field>
      <Field label="Contact name" htmlFor="b-name"><Input id="b-name" name="contact_name" required autoComplete="name" /></Field>
      <Field label="Work email" htmlFor="b-email"><Input id="b-email" name="email" type="email" required autoComplete="email" /></Field>
      <Field label="Phone" htmlFor="b-phone"><Input id="b-phone" name="phone" type="tel" required autoComplete="tel" /></Field>
      <Field label="Business type" htmlFor="b-type">
        <Select id="b-type" name="business_type" defaultValue="office">
          {["office", "hotel", "restaurant", "school", "supermarket", "events", "distributor", "other"].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
        </Select>
      </Field>
      <Field label="Expected monthly volume" htmlFor="b-vol"><Input id="b-vol" name="expected_monthly_volume" placeholder="e.g. 200 × 500ml" /></Field>
      <Field label="Anything else?" htmlFor="b-notes" className="sm:col-span-2"><Textarea id="b-notes" name="notes" rows={4} /></Field>
      <div className="sm:col-span-2 space-y-3">
        <Status state={state} />
        <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Apply for a business account"}</Button>
      </div>
    </form>
  );
}
