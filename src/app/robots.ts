import type { MetadataRoute } from "next";
import { appEnv, siteUrl } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  // Only the real shop's production deployment is indexed. The demo and Vercel previews are hidden.
  const production = appEnv() === "production" && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");
  return {
    rules: production
      ? [{ userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/delivery", "/checkout", "/cart", "/api", "/mfa", "/preview"] }]
      : [{ userAgent: "*", disallow: "/" }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
