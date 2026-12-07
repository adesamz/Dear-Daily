"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ProductImage } from "@/lib/catalogue";

export function ProductGallery({ images, name }: { images: ProductImage[]; name: string }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const img = images[active];
  if (!img) return <div className="aspect-square rounded-[2rem] bg-blush" />;
  return (
    <div className="flex flex-col-reverse gap-4 lg:flex-row lg:items-start">
      {images.length > 1 && (
        <div className="flex gap-3 overflow-x-auto lg:flex-col" role="tablist" aria-label={`${name} images`}>
          {images.map((im, i) => (
            <button
              key={im.id}
              type="button"
              role="tab"
              aria-selected={i === active}
              aria-label={`Show image ${i + 1}`}
              onClick={() => setActive(i)}
              className={cn("relative size-20 shrink-0 overflow-hidden rounded-2xl bg-blush ring-2 transition", i === active ? "ring-plum" : "ring-transparent hover:ring-border-strong")}
            >
              <Image src={im.url} alt="" fill sizes="80px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
      <div
        className="relative aspect-square flex-1 cursor-zoom-in overflow-hidden rounded-[2rem] bg-blush"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onMouseLeave={() => setZoom(null)}
      >
        <Image
          src={img.url}
          alt={img.alt || name}
          fill
          priority
          sizes="(min-width:1024px) 50vw, 100vw"
          className="object-cover transition-transform duration-300"
          style={zoom ? { transform: "scale(1.8)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
        />
        {img.is_placeholder && (
          <span className="absolute bottom-4 left-4 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-plum">Illustration — not actual product photography</span>
        )}
      </div>
    </div>
  );
}
