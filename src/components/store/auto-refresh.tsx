"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Refreshes server data a limited number of times (e.g. while waiting for a payment webhook). */
export function AutoRefresh({ seconds, max }: { seconds: number; max: number }) {
  const router = useRouter();
  const count = useRef(0);
  useEffect(() => {
    const id = setInterval(() => {
      if (count.current++ >= max) return clearInterval(id);
      router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds, max]);
  return <p className="mt-4 text-xs text-ink-muted" aria-live="polite">Checking for updates…</p>;
}
