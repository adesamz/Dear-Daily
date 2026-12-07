"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

type Item = { slug: string; name: string; image: string | null };
const KEY = "cultured:recent";

export function RecentlyViewed({ current }: { current: Item }) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    try {
      const prev: Item[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      const others = prev.filter((i) => i && i.slug !== current.slug).slice(0, 8);
      setItems(others);
      localStorage.setItem(KEY, JSON.stringify([current, ...others].slice(0, 9)));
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
