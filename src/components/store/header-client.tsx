"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog, Popover } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, Menu, Search, ShoppingBag, X } from "lucide-react";
import { useCart } from "./cart-context";

export function CartButton() {
  const { cart, setOpen, lastAddedAt } = useCart();
  const reduce = useReducedMotion();
  const count = cart?.count ?? 0;
  return (
    <button type="button" onClick={() => setOpen(true)} className="relative grid size-10 place-items-center rounded-full text-plum hover:bg-plum/5" aria-label={`Open cart, ${count} item${count === 1 ? "" : "s"}`}>
      <motion.span key={lastAddedAt} animate={reduce || !lastAddedAt ? undefined : { rotate: [0, -12, 10, -6, 0], scale: [1, 1.15, 1] }} transition={{ duration: 0.5 }}>
        <ShoppingBag className="size-5" />
      </motion.span>
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-berry px-1 text-[0.68rem] font-bold leading-5 text-white tabular-nums">{count > 99 ? "99+" : count}</span>
      )}
    </button>
  );
}

export function SearchButton() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const router = useRouter();
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="grid size-10 place-items-center rounded-full text-plum hover:bg-plum/5" aria-label="Search">
        <Search className="size-5" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-plum-900/30 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed inset-x-4 top-20 z-50 mx-auto max-w-2xl rounded-3xl bg-cream p-6 shadow-2xl" aria-describedby={undefined}>
          <Dialog.Title className="eyebrow">Search the shop</Dialog.Title>
          <form
            className="mt-3 flex items-center gap-3 border-b-2 border-plum pb-2"
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
              router.push(`/shop?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <Search className="size-6 text-plum" aria-hidden />
            <label htmlFor="site-search" className="sr-only">
              Search products
            </label>
            <input id="site-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Strawberry, Greek, bundle…" className="w-full bg-transparent font-display text-2xl text-plum placeholder:text-plum/30 focus:outline-none" />
          </form>
          <Dialog.Close className="absolute right-4 top-4 grid size-9 place-items-center rounded-full hover:bg-plum/5" aria-label="Close search">
            <X className="size-4" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ShopMenu({ categories }: { categories: { href: string; label: string; description: string | null }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="inline-flex items-center gap-1 py-2" onMouseEnter={() => setOpen(true)}>
        Shop <ChevronDown className="size-3.5" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={12} align="start" onMouseLeave={() => setOpen(false)} className="z-50 w-[min(92vw,34rem)] rounded-3xl border border-border bg-cream p-3 shadow-xl">
          <div className="grid gap-1 sm:grid-cols-2">
            <Link href="/shop" onClick={() => setOpen(false)} className="rounded-2xl p-3 hover:bg-blush/60">
              <span className="font-display text-lg text-plum">Shop all</span>
              <span className="block text-sm text-ink-muted">Every flavour, size and bundle.</span>
            </Link>
            {categories.map((c) => (
              <Link key={c.href} href={c.href} onClick={() => setOpen(false)} className="rounded-2xl p-3 hover:bg-blush/60">
                <span className="font-display text-lg text-plum">{c.label}</span>
                {c.description && <span className="block text-sm text-ink-muted">{c.description}</span>}
              </Link>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function MobileNav({ nav, categories }: { nav: { href: string; label: string }[]; categories: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, []);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="grid size-10 place-items-center rounded-full text-plum hover:bg-plum/5 lg:hidden" aria-label="Open menu">
        <Menu className="size-5" />
      </Dialog.Trigger>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-plum-900/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <motion.nav
                className="fixed inset-y-0 left-0 z-50 flex w-[86vw] max-w-sm flex-col bg-cream p-6"
                initial={reduce ? { opacity: 0 } : { x: "-100%" }}
                animate={reduce ? { opacity: 1 } : { x: 0 }}
                exit={reduce ? { opacity: 0 } : { x: "-100%" }}
                transition={{ type: "tween", ease: [0.22, 1, 0.36, 1], duration: 0.3 }}
              >
                <div className="flex items-center justify-between">
                  <Dialog.Title className="eyebrow">Menu</Dialog.Title>
                  <Dialog.Close className="grid size-10 place-items-center rounded-full hover:bg-plum/5" aria-label="Close menu">
                    <X className="size-5" />
                  </Dialog.Close>
                </div>
                <ul className="mt-8 space-y-1">
                  {nav.map((n) => (
                    <li key={n.href}>
                      <Link href={n.href} onClick={() => setOpen(false)} className="block py-2 font-display text-3xl text-plum">
                        {n.label}
                      </Link>
                    </li>
                  ))}
                </ul>
                {categories.length > 0 && (
                  <>
                    <p className="eyebrow mt-8">Categories</p>
                    <ul className="mt-3 space-y-2">
                      {categories.map((c) => (
                        <li key={c.href}>
                          <Link href={c.href} onClick={() => setOpen(false)} className="text-lg text-plum">
                            {c.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <div className="mt-auto space-y-2 border-t border-border pt-6 text-plum">
                  <Link href="/account" onClick={() => setOpen(false)} className="block">
                    Account
                  </Link>
                  <Link href="/track-order" onClick={() => setOpen(false)} className="block">
                    Track an order
                  </Link>
                </div>
              </motion.nav>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
