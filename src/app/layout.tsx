import type { Metadata, Viewport } from "next";
import { Fraunces, DM_Sans } from "next/font/google";
import { Toaster } from "sonner";
import { IdleSignOut } from "@/components/common/idle-sign-out";
import { getSiteSettings } from "@/lib/catalogue";
import { brandCssVariables } from "@/lib/brand";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["SOFT", "WONK", "opsz"],
  style: ["normal", "italic"],
  display: "swap",
});
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"], display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSiteSettings();
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return {
    metadataBase: new URL(site),
    title: { default: s.seo?.title || s.brand.name, template: `%s · ${s.brand.name}` },
    description: s.seo?.description,
    openGraph: { siteName: s.brand.name, type: "website", locale: "en_NG", images: s.seo?.og_image ? [s.seo.og_image] : undefined },
    icons: s.brand.favicon_url ? { icon: s.brand.favicon_url } : undefined,
  };
}

export const viewport: Viewport = { themeColor: "#FFF9F1", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();
  return (
    <html lang="en-NG" className={`${fraunces.variable} ${dmSans.variable}`} style={brandCssVariables(settings.brand?.colors)}>
      <body className="min-h-dvh antialiased">
        {children}
        <IdleSignOut />
        <Toaster position="bottom-center" toastOptions={{ classNames: { toast: "!rounded-2xl !border-border !font-sans" } }} />
      </body>
    </html>
  );
}
