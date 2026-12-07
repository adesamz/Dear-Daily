"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addToCartAction,
  applyCouponAction,
  getCartAction,
  removeCartItemAction,
  saveForLaterAction,
  updateCartItemAction,
  type CartActionResult,
} from "@/app/actions/cart";
import type { CartView } from "@/lib/cart-shared";

type CartCtx = {
  cart: CartView | null;
  loading: boolean;
  pending: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
  add: (variantId: string, quantity: number, options?: { selections?: { variant_id: string; quantity: number }[] }, label?: string) => Promise<boolean>;
  update: (itemId: string, quantity: number) => Promise<void>;
  remove: (itemId: string) => Promise<void>;
  saveForLater: (itemId: string) => Promise<void>;
  applyCoupon: (code: string | null) => Promise<boolean>;
  refresh: () => Promise<void>;
  lastAddedAt: number;
};

const Ctx = createContext<CartCtx | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [lastAddedAt, setLastAddedAt] = useState(0);

  const refresh = useCallback(async () => {
    try {
      setCart(await getCartAction());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const apply = useCallback((res: CartActionResult) => {
    if (res.ok) setCart(res.cart);
    else {
      if (res.cart) setCart(res.cart);
      toast.error(res.error);
    }
    return res.ok;
  }, []);

  const value = useMemo<CartCtx>(
    () => ({
      cart,
      loading,
      pending,
      open,
      setOpen,
      lastAddedAt,
      refresh,
      add: (variantId, quantity, options, label) =>
        new Promise((resolve) =>
          startTransition(async () => {
            const ok = apply(await addToCartAction({ variantId, quantity, options }));
            if (ok) {
              setLastAddedAt(Date.now());
              toast.success(label ? `${label} added to your cart` : "Added to your cart");
              setOpen(true);
            }
            resolve(ok);
          }),
        ),
      update: (itemId, quantity) => new Promise((r) => startTransition(async () => (apply(await updateCartItemAction(itemId, quantity)), r()))),
      remove: (itemId) => new Promise((r) => startTransition(async () => (apply(await removeCartItemAction(itemId)), r()))),
      saveForLater: (itemId) => new Promise((r) => startTransition(async () => (apply(await saveForLaterAction(itemId)), r()))),
      applyCoupon: (code) => new Promise((r) => startTransition(async () => r(apply(await applyCouponAction(code))))),
    }),
    [cart, loading, pending, open, lastAddedAt, refresh, apply],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
}
