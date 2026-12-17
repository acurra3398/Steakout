"use client";

import { useEffect, useState } from "react";

/** The current time, refreshed every `ms`. For "3 min ago" labels that stay true. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
