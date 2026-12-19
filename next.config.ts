import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
// APP_ENV: development | demo | production (see src/lib/env.ts). Unset on a production build means the real shop.
const appEnv = process.env.APP_ENV ?? (isDev ? "development" : "production");
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
  } catch {
    return "";
  }
})();

// Pay with ARAF embedded checkout: the only outside origin allowed to supply a script and a frame (its panel SDK
// and its checkout). Taken from ARAF_CHECKOUT_BASE_URL at build time; https only.
const arafOrigin = (() => {
  try {
    const u = new URL(process.env.ARAF_CHECKOUT_BASE_URL ?? "");
    return u.protocol === "https:" || (isDev && u.hostname === "localhost") ? u.origin : "";
  } catch {
    return "";
  }
})();

// Content-Security-Policy. Card providers redirect off-site; Pay with ARAF opens in its own sandboxed panel.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${arafOrigin ? ` ${arafOrigin}` : ""}`,
  `frame-src 'self'${arafOrigin ? ` ${arafOrigin}` : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${supabaseHost ? ` https://${supabaseHost} http://${supabaseHost}` : ""}`,
  "font-src 'self'",
  `connect-src 'self'${supabaseHost ? ` https://${supabaseHost} http://${supabaseHost} wss://${supabaseHost}` : ""}`,
  `media-src 'self'${supabaseHost ? ` https://${supabaseHost}` : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.paystack.com https://checkout.flutterwave.com",
  "object-src 'none'",
  ...((process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://") ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Keep the investor/client demo out of search engines (robots.txt also disallows it).
  ...(appEnv === "demo" ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  images: {
    // Placeholder artwork is local SVG we generate ourselves; served sandboxed.
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    // Local development only: the local Supabase stack serves uploads from 127.0.0.1, which Next blocks by default.
    // Never enabled for a hosted Supabase project; remotePatterns still limits it to the storage path.
    dangerouslyAllowLocalIP: /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(supabaseHost),
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      { protocol: "http", hostname: "127.0.0.1", port: "54321", pathname: "/storage/v1/object/public/**" },
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
