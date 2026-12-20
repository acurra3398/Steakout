"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { BuddyLine } from "@/lib/buddy";

/**
 * What Bessie in the header says. A page can give her lines about itself
 * (Home tells her your next match); otherwise she uses tips for the page.
 */
type Say = (turn: number) => BuddyLine;

let current: { say: Say } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useHeaderSay(): Say | null {
  const box = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
  return box ? box.say : null;
}

/** Render on a page to give the header cow its lines. `version` changes when the lines do. */
export function BuddySays({ say, version }: { say: Say; version: string }) {
  const latest = useRef(say);
  useEffect(() => {
    latest.current = say;
  });
  useEffect(() => {
    const box = { say: (turn: number) => latest.current(turn) };
    current = box;
    emit();
    return () => {
      if (current === box) {
        current = null;
        emit();
      }
    };
  }, [version]);
  return null;
}
