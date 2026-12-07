import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Snowflake, Truck, CalendarCheck } from "lucide-react";
import { Accordion } from "radix-ui";
import { getBestsellers, getCategories, getCollectionProducts, getFlavours, queryProducts, minPrice } from "@/lib/catalogue";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { ProductGrid } from "./product-card";
import { Reveal } from "./reveal";
import { Markdown } from "./markdown";
import { NewsletterForm } from "./newsletter-form";

type Block = { id: string; type: string; data: Record<string, unknown> };
type Cta = { label: string; href: string } | undefined;

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const safeHref = (h: string | undefined) => (h && (h.startsWith("/") || h.startsWith("https://")) ? h : "/");

function SectionHeading({ eyebrow, title, body, action }: { eyebrow?: string; title?: string; body?: string; action?: Cta }) {
  if (!title && !eyebrow) return null;
  return (
    <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        {title && <h2 className="display-lg mt-3">{title}</h2>}
        {body && <p className="mt-4 text-lg text-ink-muted">{body}</p>}
      </div>
      {action && (
        <Link href={safeHref(action.href)} className="group inline-flex items-center gap-2 font-semibold text-plum">
          {action.label} <ArrowRight className="size-4 transition group-hover:translate-x-1" />
        </Link>
      )}
    </div>
  );
}

async function Hero({ d }: { d: Record<string, unknown> }) {
  const primary = d.primary_cta as Cta;
  const secondary = d.secondary_cta as Cta;
  let from: number | null = null;
  if (d.show_price_from) {
    const all = await queryProducts({});
    const standard = all.filter((p) => p.product_type === "standard");
    if (standard.length) from = Math.min(...standard.map(minPrice));
  }
  const headline = str(d.headline) ?? "";
  const accent = str(d.headline_accent);
  return (
    <section className="relative overflow-hidden">
      <div className="grid lg:min-h-[calc(100dvh-7rem)] lg:grid-cols-2">
        <div className="container-page flex flex-col justify-center py-14 lg:max-w-none lg:py-20 lg:pl-[max(3rem,calc((100vw-88rem)/2+3rem))] lg:pr-12">
          {str(d.eyebrow) && <p className="eyebrow animate-reveal">{str(d.eyebrow)}</p>}
          <h1 className="display-xl mt-5 animate-reveal [animation-delay:80ms]">
            {headline}
            {accent && (
              <>
                {" "}
                <span className="accent-italic">{accent}</span>
              </>
            )}
          </h1>
          {str(d.body) && <p className="mt-6 max-w-md text-lg leading-relaxed text-charcoal/80 animate-reveal [animation-delay:160ms]">{str(d.body)}</p>}
          <div className="mt-9 flex flex-wrap gap-3 animate-reveal [animation-delay:240ms]">
            {primary && (
              <Button asChild size="lg">
                <Link href={safeHref(primary.href)}>
                  {primary.label} <ArrowUpRight />
                </Link>
              </Button>
            )}
            {secondary && (
              <Button asChild size="lg" variant="outline">
                <Link href={safeHref(secondary.href)}>
                  {secondary.label} <ArrowRight />
                </Link>
              </Button>
            )}
          </div>
          {from !== null && (
            <p className="mt-10 font-display text-2xl text-plum animate-reveal [animation-delay:320ms]">
              From {formatMoney(from)}
            </p>
          )}
        </div>
        <div className="relative min-h-[22rem] sm:min-h-[30rem] lg:min-h-full">
          {str(d.image_url) && <Image src={str(d.image_url)!} alt={str(d.image_alt) ?? ""} fill priority sizes="(min-width:1024px) 50vw, 100vw" className="object-cover" />}
          {str(d.image_caption) && (
            <p className="absolute left-6 top-6 rounded-full bg-plum/85 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-white backdrop-blur">
              {str(d.image_caption)}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

async function CategoryGrid({ d }: { d: Record<string, unknown> }) {
  const cats = (await getCategories()).filter((c) => !c.parent_id);
  if (!cats.length) return null;
  return (
    <section className="container-page py-20 sm:py-28">
      <SectionHeading eyebrow={str(d.eyebrow)} title={str(d.title)} action={{ label: "Shop all", href: "/shop" }} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cats.map((c, i) => (
          <Reveal key={c.id} delay={i * 0.08}>
            <Link href={`/shop/${c.slug}`} className="group relative block aspect-[4/5] overflow-hidden rounded-[1.75rem]" style={{ background: c.accent_color ?? "var(--brand-blush)" }}>
              {c.image_url && <Image src={c.image_url} alt="" fill sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" className="object-cover transition duration-700 group-hover:scale-[1.04]" />}
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-plum/70 to-transparent p-6 pt-24">
                <div>
                  <h3 className="font-display text-3xl !text-white">{c.name}</h3>
                  {c.description && <p className="mt-1 text-sm text-white/85">{c.description}</p>}
                </div>
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-plum transition group-hover:rotate-45"><ArrowUpRight className="size-5" /></span>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

async function ProductCollection({ d }: { d: Record<string, unknown> }) {
  const limit = Number(d.limit ?? 4);
  const source = str(d.source) ?? "featured";
  let products;
  if (source === "bestsellers") products = (await getBestsellers(limit)).products;
  else if (source === "new") products = (await queryProducts({ sort: "newest" })).slice(0, limit);
  else if (source === "collection" && str(d.collection_slug)) products = (await getCollectionProducts(str(d.collection_slug)!))?.products.slice(0, limit) ?? [];
  else products = (await queryProducts({ sort: "featured" })).filter((p) => p.is_featured).slice(0, limit);
  if (!products.length) return null;
  return (
    <section className="container-page py-20 sm:py-24">
      <SectionHeading eyebrow={str(d.eyebrow)} title={str(d.title)} body={str(d.body)} action={{ label: "View all", href: source === "collection" ? `/collections/${str(d.collection_slug)}` : "/shop" }} />
      <ProductGrid products={products} />
    </section>
  );
}

async function FlavourDiscovery({ d }: { d: Record<string, unknown> }) {
  const flavours = await getFlavours();
  if (!flavours.length) return null;
  return (
    <section id="flavours" className="scroll-mt-24 bg-blush/70 py-20 sm:py-28">
      <div className="container-page">
        <SectionHeading eyebrow={str(d.eyebrow)} title={str(d.title)} body={str(d.body)} />
        <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6">
          {flavours.map((f, i) => (
            <li key={f.slug} className="w-44 shrink-0 snap-start sm:w-auto">
              <Reveal delay={i * 0.05}>
                <Link href={`/products/${f.product.slug}`} className="group block text-center">
                  <span className="relative mx-auto block aspect-square overflow-hidden rounded-full ring-1 ring-plum/10 transition duration-500 group-hover:-translate-y-1.5" style={{ background: f.swatch_color ?? "#fff" }}>
                    {f.product.images[0] && <Image src={f.product.images[0].url} alt="" fill sizes="180px" className="object-cover mix-blend-multiply transition duration-700 group-hover:scale-110" />}
                  </span>
                  <span className="mt-4 block font-display text-xl text-plum">{f.value}</span>
                  <span className="text-sm text-ink-muted">from {formatMoney(minPrice(f.product))}</span>
                </Link>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

async function BundleBuilder({ d }: { d: Record<string, unknown> }) {
  const bundles = (await queryProducts({})).filter((p) => p.product_type === "bundle");
  if (!bundles.length) return null;
  return (
    <section className="container-page py-20 sm:py-28">
      <div className="grid gap-10 rounded-[2rem] bg-pistachio/70 p-6 sm:p-12 lg:grid-cols-[1fr_1.6fr] lg:items-center">
        <div>
          {str(d.eyebrow) && <p className="eyebrow">{str(d.eyebrow)}</p>}
          <h2 className="display-lg mt-3">{str(d.title)}</h2>
          {str(d.body) && <p className="mt-4 text-lg text-charcoal/80">{str(d.body)}</p>}
          <Button asChild className="mt-8" size="lg"><Link href="/bundles">See all bundles <ArrowRight /></Link></Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {bundles.slice(0, 2).map((b) => (
            <Link key={b.id} href={`/products/${b.slug}`} className="group overflow-hidden rounded-[1.5rem] bg-cream">
              <span className="relative block aspect-[4/3]">{b.images[0] && <Image src={b.images[0].url} alt={b.images[0].alt} fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover transition duration-700 group-hover:scale-105" />}</span>
              <span className="block p-5">
                <span className="block font-display text-xl text-plum">{b.name}</span>
                <span className="mt-1 block text-sm text-ink-muted">{b.short_description}</span>
                <span className="mt-3 block font-semibold text-plum">{formatMoney(minPrice(b))}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function BrandStory({ d }: { d: Record<string, unknown> }) {
  const cta = d.cta as Cta;
  return (
    <section className="bg-sage text-white">
      <div className="container-page grid gap-10 py-20 sm:py-28 lg:grid-cols-2 lg:items-center">
        <Reveal>
          {str(d.eyebrow) && <p className="eyebrow !text-pistachio">{str(d.eyebrow)}</p>}
          <h2 className="display-lg mt-4 !text-white">{str(d.title)}</h2>
          {str(d.body) && <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/85">{str(d.body)}</p>}
          {cta && <Button asChild variant="soft" size="lg" className="mt-8"><Link href={safeHref(cta.href)}>{cta.label} <ArrowRight /></Link></Button>}
        </Reveal>
        {str(d.image_url) && (
          <Reveal delay={0.1} className="relative aspect-[8/9] overflow-hidden rounded-[2rem]">
            <Image src={str(d.image_url)!} alt="" fill sizes="(min-width:1024px) 45vw, 100vw" className="object-cover" />
          </Reveal>
        )}
      </div>
    </section>
  );
}

function Subscription({ d }: { d: Record<string, unknown> }) {
  const cta = d.cta as Cta;
  return (
    <section className="container-page py-20 sm:py-24">
      <div className="flex flex-col items-start justify-between gap-8 rounded-[2rem] border border-border bg-white p-8 sm:p-12 lg:flex-row lg:items-center">
        <div className="max-w-xl">
          {str(d.eyebrow) && <p className="eyebrow">{str(d.eyebrow)}</p>}
          <h2 className="display-md mt-3">{str(d.title)}</h2>
          {str(d.body) && <p className="mt-3 text-ink-muted">{str(d.body)}</p>}
        </div>
        {cta && <Button asChild size="lg" variant="outline"><Link href={safeHref(cta.href)}>{cta.label} <CalendarCheck /></Link></Button>}
      </div>
    </section>
  );
}

function Freshness({ d }: { d: Record<string, unknown> }) {
  const items = (d.items as { title: string; body: string }[]) ?? [];
  const icons = [Snowflake, Truck, CalendarCheck];
  return (
    <section className="container-page py-20 sm:py-24">
      <SectionHeading eyebrow="Freshness" title={str(d.title)} />
      <div className="grid gap-6 sm:grid-cols-3">
        {items.map((it, i) => {
          const Icon = icons[i % icons.length];
          return (
            <Reveal key={i} delay={i * 0.08} className="rounded-[1.5rem] bg-white p-7 ring-1 ring-border">
              <Icon className="size-7 text-berry" aria-hidden />
              <h3 className="mt-5 font-display text-2xl">{it.title}</h3>
              <p className="mt-2 text-ink-muted">{it.body}</p>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

function Newsletter({ d }: { d: Record<string, unknown> }) {
  return (
    <section className="container-page py-20">
      <div className="grain rounded-[2rem] bg-blush px-6 py-14 text-center sm:px-12">
        <h2 className="display-md mx-auto max-w-xl">{str(d.title)}</h2>
        {str(d.body) && <p className="mx-auto mt-3 max-w-lg text-ink-muted">{str(d.body)}</p>}
        <div className="mx-auto mt-8 max-w-lg text-left"><NewsletterForm /></div>
      </div>
    </section>
  );
}

function Faq({ d }: { d: Record<string, unknown> }) {
  const items = (d.items as { q: string; a: string }[]) ?? [];
  return (
    <section className="container-page max-w-3xl py-16">
      {str(d.title) && <h2 className="display-md mb-8">{str(d.title)}</h2>}
      <Accordion.Root type="single" collapsible className="divide-y divide-border border-y border-border">
        {items.map((it, i) => (
          <Accordion.Item key={i} value={`q${i}`}>
            <Accordion.Header>
              <Accordion.Trigger className="group flex w-full items-center justify-between gap-6 py-5 text-left font-display text-xl text-plum">
                {it.q}
                <span aria-hidden className="text-2xl transition-transform group-data-[state=open]:rotate-45">+</span>
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content className="overflow-hidden pb-5 text-ink-muted data-[state=closed]:animate-none">
              <p>{it.a}</p>
            </Accordion.Content>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </section>
  );
}

function ImageText({ d }: { d: Record<string, unknown> }) {
  const cta = d.cta as Cta;
  const flip = Boolean(d.image_right);
  return (
    <section className="container-page grid gap-10 py-16 lg:grid-cols-2 lg:items-center">
      {str(d.image_url) && (
        <div className={`relative aspect-[4/3] overflow-hidden rounded-[2rem] ${flip ? "lg:order-2" : ""}`}>
          <Image src={str(d.image_url)!} alt={str(d.image_alt) ?? ""} fill sizes="(min-width:1024px) 45vw, 100vw" className="object-cover" />
        </div>
      )}
      <div>
        {str(d.eyebrow) && <p className="eyebrow">{str(d.eyebrow)}</p>}
        {str(d.title) && <h2 className="display-md mt-3">{str(d.title)}</h2>}
        {str(d.body) && <Markdown source={str(d.body)!} className="prose-cultured mt-4 text-lg" />}
        {cta && <Button asChild className="mt-6"><Link href={safeHref(cta.href)}>{cta.label}</Link></Button>}
      </div>
    </section>
  );
}

function PromoBanner({ d }: { d: Record<string, unknown> }) {
  const cta = d.cta as Cta;
  return (
    <section className="container-page py-10">
      <div className="flex flex-col items-start gap-6 rounded-[2rem] p-8 sm:flex-row sm:items-center sm:justify-between sm:p-12" style={{ background: str(d.background) ?? "var(--brand-plum)" }}>
        <div>
          <h2 className="display-md !text-white">{str(d.title)}</h2>
          {str(d.body) && <p className="mt-2 text-white/85">{str(d.body)}</p>}
        </div>
        {cta && <Button asChild variant="soft" size="lg"><Link href={safeHref(cta.href)}>{cta.label}</Link></Button>}
      </div>
    </section>
  );
}

function Video({ d }: { d: Record<string, unknown> }) {
  const url = str(d.url);
  // Only self-hosted MP4 from our media library (no third-party embeds/scripts through the CMS).
  if (!url || !/^(\/|https:\/\/[^/]+\.supabase\.co\/storage\/)/.test(url)) return null;
  return (
    <section className="container-page py-16">
      {str(d.title) && <h2 className="display-md mb-6">{str(d.title)}</h2>}
      <video className="aspect-video w-full rounded-[2rem] bg-black object-cover" controls preload="none" poster={str(d.poster_url)} playsInline>
        <source src={url} type="video/mp4" />
      </video>
    </section>
  );
}

function Testimonials({ d }: { d: Record<string, unknown> }) {
  // Must contain genuine, attributable customer feedback entered by the business (never fabricated).
  if (d.verified_genuine !== true) return null; // set only via the admin editor confirmation
  const items = ((d.items as { quote: string; name: string; source?: string }[]) ?? []).filter((x) => x.quote && x.name);
  if (!items.length) return null;
  return (
    <section className="container-page py-16">
      {str(d.title) && <h2 className="display-md mb-8">{str(d.title)}</h2>}
      <div className="grid gap-6 md:grid-cols-3">
        {items.map((t, i) => (
          <figure key={i} className="rounded-[1.5rem] bg-white p-7 ring-1 ring-border">
            <blockquote className="font-display text-xl text-plum">“{t.quote}”</blockquote>
            <figcaption className="mt-4 text-sm text-ink-muted">— {t.name}{t.source ? `, ${t.source}` : ""}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function CallToAction({ d }: { d: Record<string, unknown> }) {
  const cta = d.cta as Cta;
  return (
    <section className="container-page py-16 text-center">
      <h2 className="display-lg mx-auto max-w-2xl">{str(d.title)}</h2>
      {str(d.body) && <p className="mx-auto mt-4 max-w-xl text-lg text-ink-muted">{str(d.body)}</p>}
      {cta && <Button asChild size="lg" className="mt-8"><Link href={safeHref(cta.href)}>{cta.label}</Link></Button>}
    </section>
  );
}

function Social({ d }: { d: Record<string, unknown> }) {
  const items = ((d.items as { image_url: string; href?: string; alt?: string }[]) ?? []).filter((x) => x.image_url);
  if (!items.length) return null;
  return (
    <section className="container-page py-16">
      <SectionHeading eyebrow={str(d.eyebrow) ?? "On Instagram"} title={str(d.title)} action={str(d.profile_url) ? { label: "Follow us", href: str(d.profile_url)! } : undefined} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {items.slice(0, 12).map((it, i) => (
          <a key={i} href={it.href && it.href.startsWith("https://") ? it.href : undefined} target="_blank" rel="noopener" className="relative block aspect-square overflow-hidden rounded-2xl bg-blush">
            <Image src={it.image_url} alt={it.alt ?? ""} fill sizes="200px" className="object-cover transition duration-500 hover:scale-105" />
          </a>
        ))}
      </div>
    </section>
  );
}

function RichText({ d }: { d: Record<string, unknown> }) {
  return (
    <section className="container-page max-w-3xl py-14">
      <Markdown source={str(d.body) ?? ""} className="prose-cultured text-[1.05rem]" />
    </section>
  );
}

const registry: Record<string, (p: { d: Record<string, unknown> }) => React.ReactNode | Promise<React.ReactNode>> = {
  hero: Hero,
  category_grid: CategoryGrid,
  product_collection: ProductCollection,
  flavour_discovery: FlavourDiscovery,
  bundle_builder: BundleBuilder,
  brand_story: BrandStory,
  subscription: Subscription,
  freshness: Freshness,
  newsletter: Newsletter,
  faq: Faq,
  image_text: ImageText,
  promo_banner: PromoBanner,
  video: Video,
  testimonials: Testimonials,
  cta: CallToAction,
  social: Social,
  rich_text: RichText,
};

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b) => {
        const C = registry[b.type];
        return C ? <C key={b.id} d={b.data ?? {}} /> : null;
      })}
    </>
  );
}

export const BLOCK_TYPES = Object.keys(registry);
