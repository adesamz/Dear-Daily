"use client";

export function ArafAccountLinks() {
  const portalBase = process.env.NEXT_PUBLIC_ARAF_CUSTOMER_PORTAL_URL?.trim();
  if (!portalBase) return null;

  let portalUrl: string;
  try {
    const base = new URL(portalBase);
    if (base.protocol !== "https:" && base.hostname !== "localhost") return null;
    // The ARAF portal homepage presents both Sign in and Create account options.
    portalUrl = new URL("/", base).toString();
  } catch {
    return null;
  }

  return (
    <div className="pt-1">
      <a
        href={portalUrl}
        className="inline-flex items-center justify-center rounded-full bg-plum px-5 py-3 text-sm font-semibold text-white transition hover:bg-plum/90"
      >
        Continue to Pay with ARAF
      </a>
    </div>
  );
}
