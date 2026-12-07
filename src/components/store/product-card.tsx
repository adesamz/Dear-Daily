"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "radix-ui";
import { Heart, Plus, Eye, X } from "lucide-react";
import { toast } from "sonner";
import type { ProductSummary } from "@/lib/catalogue";
import { Price } from "@/components/ui/price";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toggleWishlist } from "@/app/actions/wishlist";
import { useCart } from "./cart-context";

export type CardProduct = Pick<ProductSummary, "id" | "slug" | "name" | "short_description" | "product_type" | "variants" | "images" | "is_demo" | "category" | "bundle_config">;

export function ProductCard({ product, priority = false, availability }: { product: CardProduct; priority?: boolean; availability?: Record<string, number> }) {
  const { add, pending } = useCart();
  const router = useRouter();
  const [variantId, setVariantId] = useState(product.variants[0]?.id);
  const [saved, setSaved] = useState(false);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const [img1, img2] = product.images;
  const needsChoices = product.product_type === "bundle" && product.bundle_config?.mode === "pick";
  const stock = availability && variant ? availability[variant.id] : undefined;
  const soldOut = stock !== undefined && stock <= 0;

  async function onWishlist() {
    const res = await toggleWishlist(product.id);
    if (res.needLogin) router.push(`/login?next=/products/${product.slug}`);
    else if (res.ok) {
      setSaved(Boolean(res.saved));
      toast.success(res.saved ? "Saved to your wishlist" : "Removed from your wishlist");
    }
  }

  return (
    <article className="group relative flex flex-col">
      <div className="relative aspect-[4/5] overflow-hidden rounded-[1.5rem] bg-blush">
        <Link href={`/products/${product.slug}`} aria-label={product.name} className="absolute inset-0">
          {img1 && (
            <Image src={img1.url} alt={img1.alt} fill priority={priority} sizes="(min-width:1280px) 22vw, (min-width:768px) 33vw, 50vw" className={cn("object-cover transition duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04]", img2 && "group-hover:opacity-0")} />
          )}
          {img2 && <Image src={img2.url} alt="" fill sizes="(min-width:1280px) 22vw, 50vw" className="object-cover opacity-0 transition duration-700 group-hover:opacity-100" />}
        </Link>
        <div className="pointer-events-none absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {variant?.compare_at_price_minor && <Badge tone="berry">Offer</Badge>}
          {soldOut && <Badge tone="plum">Sold out</Badge>}
          {product.is_demo && <Badge tone="warning">Demo</Badge>}
        </div>
        <div className="absolute right-3 top-3 flex flex-col gap-2 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <button type="button" onClick={onWishlist} aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`} className="grid size-10 place-items-center rounded-full bg-white/90 text-plum shadow-sm backdrop-blur hover:bg-white">
            <Heart className={cn("size-4", saved && "fill-berry text-berry")} />
          </button>
          <QuickView product={product} />
        </div>
        {!needsChoices && variant && (
          <div className="absolute inset-x-3 bottom-3 hidden translate-y-2 opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 sm:block">
            <Button className="w-full" disabled={pending || soldOut} onClick={() => add(variant.id, 1, undefined, product.name)}>
              <Plus /> Add {product.variants.length > 1 ? variant.name : "to cart"}
            </Button>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-1 flex-col">
        <h3 className="font-display text-xl leading-tight text-plum">
          <Link href={`/products/${product.slug}`} className="hover:underline decoration-1 underline-offset-4">{product.name}</Link>
        </h3>
        {product.short_description && <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{product.short_description}</p>}
        {product.variants.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={`${product.name} size`}>
            {product.variants.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={v.id === variantId}
                onClick={() => setVariantId(v.id)}
                className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition", v.id === variantId ? "border-plum bg-plum text-white" : "border-border-strong text-plum hover:border-plum")}
              >
                {v.name}
              </button>
            ))}
          </div>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          {variant && <Price amount={variant.price_minor} compareAt={variant.compare_at_price_minor} />}
          {needsChoices ? (
            <Link href={`/products/${product.slug}`} className="shrink-0 whitespace-nowrap text-sm font-semibold text-berry-700 underline-offset-4 hover:underline">Build your box</Link>
          ) : (
            variant && (
              <Button size="icon-sm" variant="outline" className="sm:hidden" disabled={pending || soldOut} onClick={() => add(variant.id, 1, undefined, product.name)} aria-label={`Add ${product.name} ${variant.name} to cart`}>
                <Plus />
              </Button>
            )
          )}
        </div>
      </div>
    </article>
  );
}

function QuickView({ product }: { product: CardProduct }) {
  const { add, pending } = useCart();
  const [variantId, setVariantId] = useState(product.variants[0]?.id);
  const variant = product.variants.find((v) => v.id === variantId);
  const needsChoices = product.product_type === "bundle" && product.bundle_config?.mode === "pick";
  return (
    <Dialog.Root>
      <Dialog.Trigger className="grid size-10 place-items-center rounded-full bg-white/90 text-plum shadow-sm backdrop-blur hover:bg-white" aria-label={`Quick view ${product.name}`}>
        <Eye className="size-4" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-plum-900/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 grid w-[min(94vw,52rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[1.75rem] bg-cream shadow-2xl sm:grid-cols-2" aria-describedby={undefined}>
          <div className="relative aspect-square bg-blush">{product.images[0] && <Image src={product.images[0].url} alt={product.images[0].alt} fill sizes="420px" className="object-cover" />}</div>
          <div className="flex flex-col p-6 sm:p-8">
            <p className="eyebrow">{product.category?.name}</p>
            <Dialog.Title className="mt-2 font-display text-3xl text-plum">{product.name}</Dialog.Title>
            {product.short_description && <p className="mt-2 text-ink-muted">{product.short_description}</p>}
            {product.variants.length > 1 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {product.variants.map((v) => (
                  <button key={v.id} type="button" onClick={() => setVariantId(v.id)} aria-pressed={v.id === variantId} className={cn("rounded-full border px-4 py-2 text-sm font-semibold", v.id === variantId ? "border-plum bg-plum text-white" : "border-border-strong text-plum")}>
                    {v.name}
                  </button>
                ))}
              </div>
            )}
            {variant && <Price className="mt-5" size="lg" amount={variant.price_minor} compareAt={variant.compare_at_price_minor} />}
            <div className="mt-auto flex flex-col gap-2 pt-6">
              {needsChoices ? (
                <Button asChild><Link href={`/products/${product.slug}`}>Choose flavours</Link></Button>
              ) : (
                <Dialog.Close asChild>
                  <Button disabled={pending || !variant} onClick={() => variant && add(variant.id, 1, undefined, product.name)}>Add to cart</Button>
                </Dialog.Close>
              )}
              <Button asChild variant="ghost"><Link href={`/products/${product.slug}`}>View full details</Link></Button>
            </div>
          </div>
          <Dialog.Close className="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-white/90" aria-label="Close"><X className="size-4" /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ProductGrid({ products, availability, priorityCount = 0 }: { products: CardProduct[]; availability?: Record<string, number>; priorityCount?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4">
      {products.map((p, i) => (
        <ProductCard key={p.id} product={p} availability={availability} priority={i < priorityCount} />
      ))}
    </div>
  );
}
