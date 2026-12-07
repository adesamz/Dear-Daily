import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, PauseCircle, Bell } from "lucide-react";
import { getAllActiveProducts, getSiteSettings } from "@/lib/catalogue";
import { ProductGrid } from "@/components/store/product-card";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Subscriptions", description: "Never run out — scheduled yoghurt deliveries you can pause or skip any time.", alternates: { canonical: "/subscriptions" } };

export default async function SubscriptionsPage() {
  const settings = await getSiteSettings();
  if (!settings.commerce.subscriptions_enabled) {
    return (
      <section className="container-page py-32 text-center">
        <h1 className="display-lg">Subscriptions are coming soon</h1>
        <p className="mt-4 text-ink-muted">Join the newsletter to hear when they launch.</p>
        <Button asChild className="mt-8"><Link href="/shop">Shop now</Link></Button>
      </section>
    );
  }
  const products = (await getAllActiveProducts()).filter((p) => p.product_type === "standard").slice(0, 8);
  const steps = [
    { icon: CalendarClock, title: "Choose your rhythm", body: "Weekly, fortnightly or monthly — on the delivery day that suits you." },
    { icon: Bell, title: "We remind you first", body: "Before each delivery we send a reminder and a secure payment link. Nothing is charged without your action." },
    { icon: PauseCircle, title: "Pause, skip or cancel", body: "Manage everything from your account, any time, no fees." },
  ];
  return (
    <>
      <section className="bg-pistachio/60">
        <div className="container-page py-16 sm:py-24">
          <p className="eyebrow">Subscribe & relax</p>
          <h1 className="display-xl mt-4 max-w-3xl">Your fridge, <span className="accent-italic">always stocked</span></h1>
          <p className="mt-6 max-w-xl text-lg text-charcoal/80">Set up a recurring delivery from your account after your first order.</p>
          <Button asChild size="lg" className="mt-8"><Link href="/account/subscriptions">Start a subscription</Link></Button>
        </div>
      </section>
      <section className="container-page grid gap-6 py-16 sm:grid-cols-3">
        {steps.map((s) => (
          <div key={s.title} className="rounded-[1.5rem] bg-white p-7 ring-1 ring-border">
            <s.icon className="size-7 text-berry" aria-hidden />
            <h2 className="mt-5 font-display text-2xl">{s.title}</h2>
            <p className="mt-2 text-ink-muted">{s.body}</p>
          </div>
        ))}
      </section>
      {products.length > 0 && (
        <section className="container-page pb-20">
          <h2 className="display-md mb-8">Popular for subscription</h2>
          <ProductGrid products={products} />
        </section>
      )}
    </>
  );
}
