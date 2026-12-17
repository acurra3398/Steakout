"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo } from "react";
import { getMeta } from "@/lib/db";
import { useSettings } from "@/lib/event";
import { nexusKeyFor, pitsMetaKey, refreshPits, type StoredPits } from "./pits-client";

/**
 * The current event's pit addresses, team number -> "A12", from this phone's copy.
 * Empty when the event has no pit map or we haven't fetched one. `refresh` asks
 * Nexus again when it's been a couple of minutes (pit pages pass it).
 */
export function usePits(eventKey: string | null | undefined, opts: { refresh?: boolean } = {}): ReadonlyMap<number, string> {
  const settings = useSettings();
  const nexusKey = eventKey && settings !== undefined ? nexusKeyFor(eventKey, settings) : null;
  const stored = useLiveQuery(
    async () => (eventKey ? ((await getMeta<StoredPits>(pitsMetaKey(eventKey))) ?? null) : null),
    [eventKey],
  );

  const refresh = opts.refresh === true;
  useEffect(() => {
    if (!eventKey || !nexusKey) return;
    // Pit pages always check; elsewhere only when we've never fetched or the Nexus key changed.
    if (refresh || stored === null || (stored && stored.nexusKey !== nexusKey)) void refreshPits(eventKey);
  }, [eventKey, nexusKey, refresh, stored]);

  return useMemo(() => {
    const out = new Map<number, string>();
    if (!stored?.pits || stored.nexusKey !== nexusKey) return out;
    for (const [team, pit] of Object.entries(stored.pits)) out.set(Number(team), pit);
    return out;
  }, [stored, nexusKey]);
}
