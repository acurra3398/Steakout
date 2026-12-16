"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Small per-device preferences in localStorage, readable as React state. */
const listeners = new Set<() => void>();

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const raw = window.localStorage.getItem(`pref:${key}`);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function usePref<T>(key: string, fallback: T): [T, (v: T) => void] {
  const subscribe = useCallback((l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  const raw = useSyncExternalStore(
    subscribe,
    () => (typeof window === "undefined" ? null : window.localStorage.getItem(`pref:${key}`)),
    () => null,
  );
  const value = raw == null ? fallback : (read<T>(key, fallback) as T);
  const set = useCallback(
    (v: T) => {
      window.localStorage.setItem(`pref:${key}`, JSON.stringify(v));
      listeners.forEach((l) => l());
    },
    [key],
  );
  return [value, set];
}
