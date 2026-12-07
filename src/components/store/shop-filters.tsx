"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { cn } from "@/lib/utils";

type Attr = { slug: string; name: string; attribute_values: { slug: string; value: string; swatch_color: string | null }[] };

export const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "name", label: "Name" },
];

function useParamsUpdater() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  function set(mutator: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params.toString());
    mutator(next);
    start(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }
  return { params, set, pending };
}

function FilterGroups({ attributes }: { attributes: Attr[] }) {
  const { params, set } = useParamsUpdater();
  return (
    <div className="space-y-8">
      {attributes.map((a) => {
        const selected = params.getAll(a.slug);
        return (
          <fieldset key={a.slug}>
            <legend className="eyebrow mb-3">{a.name}</legend>
            <div className="flex flex-wrap gap-2">
              {a.attribute_values.map((v) => {
                const on = selected.includes(v.slug);
                return (
                  <button
                    key={v.slug}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      set((p) => {
                        const cur = p.getAll(a.slug);
                        p.delete(a.slug);
                        (on ? cur.filter((x) => x !== v.slug) : [...cur, v.slug]).forEach((x) => p.append(a.slug, x));
                      })
                    }
                    className={cn(
                      "inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm transition",
                      on ? "border-plum bg-plum text-white" : "border-border-strong bg-white hover:border-plum",
                    )}
                  >
                    {v.swatch_color && <span aria-hidden className="size-3 rounded-full ring-1 ring-black/10" style={{ background: v.swatch_color }} />}
                    {v.value}
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

export function ShopToolbar({ attributes, count }: { attributes: Attr[]; count: number }) {
  const { params, set, pending } = useParamsUpdater();
  const active = attributes.flatMap((a) => params.getAll(a.slug).map((s) => ({ attr: a.slug, slug: s, label: a.attribute_values.find((v) => v.slug === s)?.value ?? s })));
  return (
    <div className="mb-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted" aria-live="polite">
          {pending ? "Updating…" : `${count} ${count === 1 ? "product" : "products"}`}
        </p>
        <div className="flex items-center gap-2">
          <Dialog.Root>
            <Dialog.Trigger className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-white px-4 text-sm font-semibold text-plum lg:hidden">
              <SlidersHorizontal className="size-4" /> Filters{active.length ? ` (${active.length})` : ""}
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-plum/40 backdrop-blur-sm" />
              <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-[min(24rem,90vw)] flex-col overflow-y-auto bg-cream p-6">
                <div className="mb-6 flex items-center justify-between">
                  <Dialog.Title className="font-display text-2xl text-plum">Filters</Dialog.Title>
                  <Dialog.Close aria-label="Close filters" className="grid size-10 place-items-center rounded-full hover:bg-blush"><X className="size-5" /></Dialog.Close>
                </div>
                <Dialog.Description className="sr-only">Narrow the products shown</Dialog.Description>
                <FilterGroups attributes={attributes} />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <label className="sr-only" htmlFor="sort">Sort by</label>
          <select
            id="sort"
            className="field !w-auto !rounded-full !py-2.5 text-sm"
            value={params.get("sort") ?? "featured"}
            onChange={(e) => set((p) => (e.target.value === "featured" ? p.delete("sort") : p.set("sort", e.target.value)))}
          >
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((f) => (
            <button
              key={`${f.attr}:${f.slug}`}
              type="button"
              onClick={() => set((p) => { const cur = p.getAll(f.attr).filter((x) => x !== f.slug); p.delete(f.attr); cur.forEach((x) => p.append(f.attr, x)); })}
              className="inline-flex items-center gap-1.5 rounded-full bg-blush px-3 py-1.5 text-sm text-plum"
            >
              {f.label} <X className="size-3.5" aria-label="remove" />
            </button>
          ))}
          <button type="button" className="text-sm font-semibold text-berry-700 underline" onClick={() => set((p) => attributes.forEach((a) => p.delete(a.slug)))}>Clear all</button>
        </div>
      )}
    </div>
  );
}

export function FilterSidebar({ attributes }: { attributes: Attr[] }) {
  return (
    <aside className="hidden lg:block" aria-label="Filters">
      <div className="sticky top-28"><FilterGroups attributes={attributes} /></div>
    </aside>
  );
}
