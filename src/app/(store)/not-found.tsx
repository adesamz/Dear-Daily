import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Rendered inside the store layout, which already provides <main>. */
export default function StoreNotFound() {
  return (
    <section aria-labelledby="nf-title" className="container-page flex min-h-[70vh] flex-col items-center justify-center py-24 text-center">
      <p className="eyebrow">404</p>
      <h1 id="nf-title" className="display-lg mt-4">This spoonful went missing</h1>
      <p className="mt-4 max-w-md text-lg text-ink-muted">The page you&apos;re looking for has moved or doesn&apos;t exist.</p>
      <div className="mt-8 flex gap-3">
        <Button asChild><Link href="/shop">Shop yoghurt</Link></Button>
        <Button asChild variant="outline"><Link href="/">Home</Link></Button>
      </div>
    </section>
  );
}
