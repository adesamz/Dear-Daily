import type { Metadata } from "next";
import { CartPageClient } from "@/components/store/cart-page";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

export default function CartPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="display-lg mb-10">Your cart</h1>
      <CartPageClient />
    </div>
  );
}
