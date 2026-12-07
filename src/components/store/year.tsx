"use client";
import { useEffect, useState } from "react";

/** Current year, computed in the browser (avoids a build-time timestamp in prerendered HTML). */
export function Year() {
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => setYear(new Date().getFullYear()), []);
  return <span>{year ?? ""}</span>;
}
