"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="mx-auto max-w-lg py-24 text-center" role="alert">
      <h1 className="font-display text-3xl text-plum">Something went wrong</h1>
      <p className="mt-3 text-sm text-ink-muted">The action was not completed. Try again, or check the audit log. {error.digest && <>Reference: <code>{error.digest}</code></>}</p>
      <div className="mt-6 flex justify-center gap-3"><Button onClick={reset}>Try again</Button><Button asChild variant="ghost"><Link href="/admin">Dashboard</Link></Button></div>
    </section>
  );
}
