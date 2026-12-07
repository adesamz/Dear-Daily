"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** Current year, rendered on the client only (avoids reading the clock during prerendering). */
export function Year() {
  const year = useSyncExternalStore(noop, () => new Date().getFullYear(), () => null);
  return <span>{year ?? ""}</span>;
}
