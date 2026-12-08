import { AnnouncementBar, SiteHeader } from "@/components/store/header";
import { SiteFooter } from "@/components/store/footer";
import { CartProvider } from "@/components/store/cart-context";
import { CartDrawer } from "@/components/store/cart-drawer";
import { DemoBanner } from "@/components/store/demo-banner";

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-plum focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>
      <DemoBanner />
      <AnnouncementBar />
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
      <CartDrawer />
    </CartProvider>
  );
}
