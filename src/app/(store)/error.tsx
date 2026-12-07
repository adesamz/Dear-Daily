"use client";

import { Button } from "@/components/ui/button";

export default function StoreError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="container-page py-32 text-center" role="alert">
      <h1 className="display-md">Something went wrong</h1>
      <p className="mt-3 text-ink-muted">Please try again. If you were paying, you have not been charged twice — check your email or track your order.</p>
      <Button className="mt-8" onClick={reset}>Try again</Button>
    </section>
  );
}
