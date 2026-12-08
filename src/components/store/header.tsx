import Link from "next/link";
import { User } from "lucide-react";
import { getCategories, getSiteSettings } from "@/lib/catalogue";
import { CartButton, MobileNav, SearchButton, ShopMenu } from "./header-client";

export async function AnnouncementBar() {
  const s = await getSiteSettings();
  const messages = s.announcement?.enabled ? (s.announcement.messages ?? []).filter(Boolean) : [];
  if (!messages.length) return null;
  return (
    <div className="bg-plum text-white">
      <p className="container-page flex items-center justify-center gap-3 py-2 text-center text-xs font-medium tracking-wide sm:text-[0.8rem]">
        {messages.map((m, i) => (
          <span key={i} className={i > 0 ? "hidden items-center gap-3 sm:inline-flex" : "inline-flex items-center gap-3"}>
            {i > 0 && <span aria-hidden className="text-berry">✦</span>}
            {m}
          </span>
        ))}
      </p>
    </div>
  );
}

export async function SiteHeader() {
  const [s, categories] = await Promise.all([getSiteSettings(), getCategories()]);
  const nav = [
    { href: "/shop", label: "Shop" },
    { href: "/bundles", label: "Bundles" },
    ...(s.commerce?.subscriptions_enabled ? [{ href: "/subscriptions", label: "Subscriptions" }] : []),
    { href: "/about", label: "Our Story" },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-cream/90 backdrop-blur-md">
      <div className="container-page flex h-16 items-center gap-4 sm:h-[4.5rem]">
        <MobileNav nav={nav} categories={categories.map((c) => ({ href: `/shop/${c.slug}`, label: c.name }))} />
        <Link href="/" className="whitespace-nowrap font-display text-lg font-semibold tracking-[0.1em] text-plum sm:text-2xl sm:tracking-[0.18em]" aria-label={`${s.brand.name} — home`}>
          {s.brand.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.brand.logo_url} alt={s.brand.name} className="h-8 w-auto" />
          ) : (
            s.brand.name.toUpperCase()
          )}
        </Link>
        <nav aria-label="Main" className="mx-auto hidden items-center gap-7 text-[0.92rem] font-medium text-plum lg:flex">
          <ShopMenu categories={categories.map((c) => ({ href: `/shop/${c.slug}`, label: c.name, description: c.description }))} />
          {nav.slice(1).map((n) => (
            <Link key={n.href} href={n.href} className="relative py-2 after:absolute after:inset-x-0 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-plum after:transition-transform hover:after:scale-x-100">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <SearchButton />
          <Link href="/account" className="grid size-10 place-items-center rounded-full text-plum hover:bg-plum/5" aria-label="Your account">
            <User className="size-5" />
          </Link>
          <CartButton />
        </div>
      </div>
    </header>
  );
}
