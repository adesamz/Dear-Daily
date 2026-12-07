"use client";

import Link from "next/link";
import { Dialog } from "radix-ui";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { X, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCart } from "./cart-context";
import { CartLines } from "./cart-lines";
import { CheckoutButton, CouponForm, Totals } from "./cart-summary";

export function CartDrawer() {
  const { open, setOpen, cart, loading } = useCart();
  const reduce = useReducedMotion();
  const empty = !loading && (!cart || cart.items.length === 0);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-plum-900/30 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <motion.aside
                className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-cream shadow-2xl"
                initial={reduce ? { opacity: 0 } : { x: "100%" }}
                animate={reduce ? { opacity: 1 } : { x: 0 }}
                exit={reduce ? { opacity: 0 } : { x: "100%" }}
                transition={{ type: "tween", ease: [0.22, 1, 0.36, 1], duration: 0.35 }}
              >
                <div className="flex items-center justify-between border-b border-border px-6 py-5">
                  <Dialog.Title className="font-display text-2xl text-plum">Your cart</Dialog.Title>
                  <Dialog.Close className="grid size-10 place-items-center rounded-full hover:bg-plum/5" aria-label="Close cart">
                    <X className="size-5" />
                  </Dialog.Close>
                </div>
                <div className="flex-1 overflow-y-auto px-6">
                  {loading ? (
                    <div className="space-y-4 py-6">
                      <div className="skeleton h-24" />
                      <div className="skeleton h-24" />
                    </div>
                  ) : empty ? (
                    <div className="grid h-full place-items-center py-16 text-center">
                      <div>
                        <ShoppingBag className="mx-auto size-10 text-berry" aria-hidden />
                        <p className="mt-4 font-display text-2xl text-plum">Your cart is empty</p>
                        <p className="mt-2 text-sm text-ink-muted">A little joy is only a spoonful away.</p>
                        <Button asChild className="mt-6" onClick={() => setOpen(false)}>
                          <Link href="/shop">Start shopping</Link>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <CartLines compact />
                  )}
                </div>
                {!empty && !loading && (
                  <div className="space-y-4 border-t border-border bg-white/60 px-6 py-5">
                    <CouponForm />
                    <Totals />
                    <CheckoutButton onNavigate={() => setOpen(false)} />
                    <Link href="/cart" onClick={() => setOpen(false)} className="block text-center text-sm font-medium text-plum underline-offset-4 hover:underline">
                      View full cart
                    </Link>
                  </div>
                )}
              </motion.aside>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
