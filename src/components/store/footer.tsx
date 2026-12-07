import Link from "next/link";
import { getPaymentMethods, getSiteSettings } from "@/lib/catalogue";
import { NewsletterForm } from "./newsletter-form";
import { Year } from "./year";

export async function SiteFooter() {
  const [s, methods] = await Promise.all([getSiteSettings(), getPaymentMethods()]);
  const social = Object.entries(s.social ?? {}).filter(([, v]) => Boolean(v)) as [string, string][];
  const wa = s.contact?.whatsapp?.replace(/[^\d]/g, "");
  return (
    <footer className="mt-24 bg-plum text-white/85">
      <div className="container-page grid gap-12 py-16 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-md">
          <p className="font-display text-4xl text-white">{s.brand.name}</p>
          <p className="mt-3 font-display text-xl italic text-blush">{s.brand.tagline}</p>
          <div className="mt-8">
            <p className="mb-3 text-sm font-semibold text-white">Get the good news first</p>
            <NewsletterForm tone="dark" />
          </div>
        </div>
        <FooterCol title="Shop" links={[["/shop", "All products"], ["/bundles", "Bundles"], ...(s.commerce?.subscriptions_enabled ? [["/subscriptions", "Subscriptions"]] as [string, string][] : []), ...(s.commerce?.corporate_enabled ? [["/corporate", "Corporate & wholesale"]] as [string, string][] : []), ["/blog", "Journal"]]} />
        <FooterCol title="Help" links={[["/track-order", "Track an order"], ["/faq", "FAQs"], ["/delivery-policy", "Delivery information"], ["/refund-policy", "Refund policy"], ["/contact", "Contact us"]]} />
        <div>
          <p className="eyebrow !text-white/60">Get in touch</p>
          <ul className="mt-4 space-y-2 text-sm">
            {s.contact?.email && <li><a className="hover:text-white" href={`mailto:${s.contact.email}`}>{s.contact.email}</a></li>}
            {s.contact?.phone && <li><a className="hover:text-white" href={`tel:${s.contact.phone}`}>{s.contact.phone}</a></li>}
            {wa && <li><a className="hover:text-white" href={`https://wa.me/${wa}`} rel="noopener" target="_blank">WhatsApp support</a></li>}
            {s.contact?.address && <li className="text-white/60">{s.contact.address}</li>}
            {s.contact?.hours && <li className="text-white/60">{s.contact.hours}</li>}
          </ul>
          {social.length > 0 && (
            <ul className="mt-6 flex flex-wrap gap-3 text-sm">
              {social.map(([k, v]) => (
                <li key={k}><a href={v} rel="noopener" target="_blank" className="capitalize hover:text-white">{k}</a></li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-4 py-6 text-xs text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <p>© <Year /> {s.brand.name}. All rights reserved.</p>
          {methods.length > 0 && <p>We accept: {[...new Set(methods.map((m) => m.display_name.replace(/\s*\(.*\)/, "")))].join(" · ")}</p>}
          <nav aria-label="Legal" className="flex gap-4">
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
            <Link href="/terms" className="hover:text-white">Terms</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="eyebrow !text-white/60">{title}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map(([href, label]) => (
          <li key={href}><Link href={href} className="hover:text-white">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}
