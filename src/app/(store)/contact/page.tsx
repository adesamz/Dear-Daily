import type { Metadata } from "next";
import { Mail, Phone, MessageCircle, MapPin, Clock } from "lucide-react";
import { getSiteSettings } from "@/lib/catalogue";
import { ContactForm } from "@/components/store/forms";

export const metadata: Metadata = { title: "Contact us", description: "Questions about an order, delivery or our products? We'd love to help.", alternates: { canonical: "/contact" } };

export default async function ContactPage() {
  const { contact } = await getSiteSettings();
  const wa = contact.whatsapp?.replace(/[^\d]/g, "");
  const items = [
    contact.email && { icon: Mail, label: "Email", value: contact.email, href: `mailto:${contact.email}` },
    contact.phone && { icon: Phone, label: "Phone", value: contact.phone, href: `tel:${contact.phone.replace(/\s/g, "")}` },
    wa && { icon: MessageCircle, label: "WhatsApp", value: contact.whatsapp!, href: `https://wa.me/${wa}` },
    contact.address && { icon: MapPin, label: "Visit", value: contact.address },
    contact.hours && { icon: Clock, label: "Hours", value: contact.hours },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: string; href?: string }[];
  return (
    <div className="container-page grid gap-12 py-14 lg:grid-cols-[1fr_1.4fr]">
      <div>
        <p className="eyebrow">We&apos;re here</p>
        <h1 className="display-lg mt-3">Say hello</h1>
        <p className="mt-4 text-lg text-ink-muted">Questions about an order, delivery or our products? Send a note and we&apos;ll get back to you.</p>
        <ul className="mt-10 space-y-5">
          {items.map((i) => (
            <li key={i.label} className="flex gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blush text-plum"><i.icon className="size-5" aria-hidden /></span>
              <span>
                <span className="block text-sm text-ink-muted">{i.label}</span>
                {i.href ? <a className="font-semibold text-plum hover:underline" href={i.href} {...(i.href.startsWith("https") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{i.value}</a> : <span className="font-semibold text-plum">{i.value}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-10"><ContactForm /></div>
    </div>
  );
}
