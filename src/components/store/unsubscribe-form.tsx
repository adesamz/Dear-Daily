"use client";

import { useActionState } from "react";
import { unsubscribeAction } from "@/app/actions/public";
import { Button } from "@/components/ui/button";

/** Unsubscribing requires an explicit click (email link scanners issue GET requests and must not unsubscribe people). */
export function UnsubscribeForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(unsubscribeAction, null);
  if (state?.ok) return <p role="status" className="font-display text-2xl text-plum">{state.message}</p>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" size="lg" disabled={pending}>{pending ? "Updating…" : "Unsubscribe from marketing"}</Button>
      {state && <p role="alert" className="text-sm text-[var(--color-danger)]">{state.message}</p>}
    </form>
  );
}
