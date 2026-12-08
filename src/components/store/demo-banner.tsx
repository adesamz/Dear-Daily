import { isDemo } from "@/lib/env";

/** Shown on every storefront page of the demo site (APP_ENV=demo). Renders nothing on the real shop. */
export function DemoBanner() {
  if (!isDemo()) return null;
  return (
    <div role="note" className="bg-[#fdf1d8] text-[var(--color-warning)]">
      <p className="container-page py-2 text-center text-xs font-semibold tracking-wide sm:text-[0.8rem]">
        Demo site — sample products and test payments only. No real orders are placed and no real money moves.
      </p>
    </div>
  );
}
