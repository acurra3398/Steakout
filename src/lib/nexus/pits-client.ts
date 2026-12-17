"use client";

import { db, getMeta, setMeta } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import type { Settings } from "@/lib/model";
import { authHeader } from "@/lib/supabase";
import { demoPits, type PitMap, type PitsResponse } from "./pits";
import { parseNexusKey } from "./types";

/**
 * Pit addresses on this phone. Fetched when the event downloads and when a pit
 * page opens, kept in Dexie meta per event so they show with no signal.
 * Nothing here blocks the UI: every failure keeps what we had.
 */

export interface StoredPits {
  /** The Nexus event key these came from. */
  nexusKey: string;
  /** Null: the event has no pit map on Nexus. */
  pits: PitMap | null;
  fetchedAt: number;
}

export const pitsMetaKey = (eventKey: string) => `pits:${eventKey}`;
const FRESH_MS = 2 * 60_000;

/** The Nexus key for an event: the head scout's override when it's for this event, else the event key. */
export function nexusKeyFor(eventKey: string, settings: Settings | null | undefined): string {
  const override = settings?.eventKey === eventKey ? parseNexusKey(settings.nexusEventKey) : null;
  return override ?? parseNexusKey(eventKey) ?? eventKey.toLowerCase();
}

const inflight = new Map<string, Promise<void>>();

/** Fetch this event's pit addresses unless we have fresh ones. `force` skips the two-minute wait. */
export function refreshPits(eventKey: string, opts: { force?: boolean } = {}): Promise<void> {
  const running = inflight.get(eventKey);
  if (running) return running;
  const p = load(eventKey, opts.force === true)
    .catch(() => {})
    .finally(() => inflight.delete(eventKey));
  inflight.set(eventKey, p);
  return p;
}

async function load(eventKey: string, force: boolean) {
  const nexusKey = nexusKeyFor(eventKey, await db.settings.get("team"));
  const stored = await getMeta<StoredPits>(pitsMetaKey(eventKey));
  const same = stored?.nexusKey === nexusKey;
  if (!force && same && Date.now() - stored.fetchedAt < FRESH_MS) return;

  if (isDemo()) {
    const bundle = await db.events.get(eventKey);
    if (!bundle) return;
    const pits = demoPits(bundle.teams.map((t) => t.team_number));
    await setMeta(pitsMetaKey(eventKey), { nexusKey, pits, fetchedAt: Date.now() } satisfies StoredPits);
    return;
  }

  if (!navigator.onLine) return;
  const res = await fetch(`/api/nexus/pits?event=${encodeURIComponent(nexusKey)}`, { headers: await authHeader(), cache: "no-store" });
  if (!res.ok) return; // Signed out, no Nexus key on the server, Nexus down: keep what we have.
  const body = (await res.json()) as PitsResponse;
  await setMeta(pitsMetaKey(eventKey), {
    nexusKey,
    pits: body.found ? (body.pits ?? {}) : null,
    fetchedAt: Date.now(),
  } satisfies StoredPits);
}
