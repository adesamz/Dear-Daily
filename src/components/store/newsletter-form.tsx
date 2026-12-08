"use client";

import { useActionState } from "react";
import { subscribeNewsletter } from "@/app/actions/public";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function NewsletterForm({ tone = "light" }: { tone?: "light" | "dark" }) {
  const [state, action, pending] = useActionState(subscribeNewsletter, null);
  const dark = tone === "dark";
  if (state?.ok) return <p className={cn("font-display text-xl", dark ? "text-white" : "text-plum")} role="status">{state.message}</p>;
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`nl-${tone}`} className="sr-only">Email address</label>
        <input id={`nl-${tone}`} name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={cn("field h-12 flex-1", dark && "border-white/30 bg-white/10 text-white placeholder:text-white/50")} />
        <Button type="submit" variant={dark ? "soft" : "primary"} size="md" className="h-12" disabled={pending}>
          {pending ? "Subscribing…" : "Subscribe"}
        </Button>
      </div>
      <label className={cn("flex items-start gap-2 text-xs", dark ? "text-white/80" : "text-ink-muted")}>
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 accent-berry" />
        I agree to receive marketing emails from Dear and Daily. I can unsubscribe at any time.
      </label>
      {state && !state.ok && <p role="alert" className="text-sm text-[var(--color-danger)]">{state.message}</p>}
    </form>
  );
}
