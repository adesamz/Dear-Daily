"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useSyncExternalStore } from "react";

type Item = { slug: string; name: string; image: string | null };
const KEY = "dear-daily:recent";

function parse(raw: string): Item[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((i) => i && typeof i.slug === "string") : [];
  } catch {
    return [];
  }
}
function readStorage() {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
}
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

export function RecentlyViewed({ current }: { current: Item }) {
  const raw = useSyncExternalStore(subscribe, readStorage, () => "[]");
  const items = useMemo(() => parse(raw).filter((i) => i.slug !== current.slug).slice(0, 8), [raw, current.slug]);
  useEffect(() => {
    try {
      const prev = parse(localStorage.getItem(KEY) ?? "[]").filter((i) => i.slug !== current.slug);
      localStorage.setItem(KEY, JSON.stringify([current, ...prev].slice(0, 9)));
    } catch {
      /* storage unavailable */
    }
  }, [current]);
  if (!items.length) return null;
  return (
    <section className="container-page py-14" aria-labelledby="recent-h">
      <h2 id="recent-h" className="display-md mb-6">Recently viewed</h2>
      <ul className="flex gap-4 overflow-x-auto pb-2">
        {items.map((i) => (
          <li key={i.slug} className="w-36 shrink-0">
            <Link href={`/products/${i.slug}`} className="group block">
              <span className="relative block aspect-square overflow-hidden rounded-2xl bg-blush">
                {i.image && <Image src={i.image} alt="" fill sizes="144px" className="object-cover transition group-hover:scale-105" />}
              </span>
              <span className="mt-2 block text-sm font-semibold text-plum">{i.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
