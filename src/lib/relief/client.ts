"use client";

import { authHeader, isSupabaseConfigured } from "@/lib/supabase";
import type { Station } from "@/game/types";

/**
 * Rings the head scouts' phones about a relief request. The note syncs on its
 * own; this is best effort, so it never throws. Returns how many were reached,
 * or null when we couldn't ask (offline, demo).
 */
export async function ringLeads(matchKey: string, station: Station): Promise<number | null> {
  if (!isSupabaseConfigured() || !navigator.onLine) return null;
  try {
    const res = await fetch("/api/relief", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ matchKey, station }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { reached?: number };
    return typeof json.reached === "number" ? json.reached : null;
  } catch {
    return null;
  }
}
