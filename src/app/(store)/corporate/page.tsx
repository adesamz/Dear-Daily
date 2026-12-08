import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Building2, Receipt, Truck } from "lucide-react";
import { getSiteSettings } from "@/lib/catalogue";
import { CorporateForm } from "@/components/store/forms";

export const metadata: Metadata = { title: "Corporate & wholesale", description: "Dear and Daily for offices, hotels, restaurants, schools and retailers.", alternates: { canonical: "/corporate" } };

export default async function CorporatePage() {
  const settings = await getSiteSettings();
  if (!settings.commerce.corporate_enabled) notFound();
  const perks = [
    { icon: Building2, title: "Dedicated account", body: "One contact for orders, quotes and scheduling." },
    { icon: Receipt, title: "Quotations & invoices", body: "Formal quotations with clear pricing. Approved accounts may be offered agreed terms." },
    { icon: Truck, title: "Scheduled cold-chain delivery", body: "Recurring drops planned around your week." },
  ];
  return (
    <div className="container-page py-14">
      <p className="eyebrow">For business</p>
      <h1 className="display-lg mt-3 max-w-3xl">Corporate & wholesale orders</h1>
      <div className="mt-10 grid gap-6 sm:grid-cols-3">
        {perks.map((p) => (
          <div key={p.title} className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
            <p.icon className="size-6 text-berry" aria-hidden />
            <h2 className="mt-4 font-display text-xl">{p.title}</h2>
            <p className="mt-2 text-sm text-ink-muted">{p.body}</p>
          </div>
        ))}
      </div>
      <div className="mt-12 rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-10">
        <h2 className="display-md mb-6">Apply for a business account</h2>
        <CorporateForm />
      </div>
    </div>
  );
}
