"use client";

export function ArafAccountLinks() {
  const portalBase = process.env.NEXT_PUBLIC_ARAF_CUSTOMER_PORTAL_URL?.trim();
  if (!portalBase) return null;

  let loginUrl: string;
  let registerUrl: string;
  try {
    const base = new URL(portalBase);
    if (base.protocol !== "https:" && base.hostname !== "localhost") return null;
    loginUrl = new URL("/account/login", base).toString();
    registerUrl = new URL("/account/register", base).toString();
  } catch {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-3 pt-1">
      <a href={loginUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-plum/30 px-4 py-2 text-sm font-semibold text-plum underline-offset-4 hover:underline">
        Sign in to ARAF
      </a>
      <a href={registerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full bg-plum px-4 py-2 text-sm font-semibold text-white hover:bg-plum/90">
        Create ARAF account
      </a>
    </div>
  );
}
