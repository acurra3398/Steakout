"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo } from "react";
import { useOnline } from "@/components/receipts/ReceiptPlayer";
import {
  DEMO_SELECTION_MOVES,
  demoSelection,
  hasAlliances,
  pickSource,
  planCrossOffs,
  playoffsStarted,
  seats,
  shouldFollow,
  type AlliancesResponse,
  type StoredAlliances,
} from "@/lib/alliances";
import { db, getMeta, setMeta } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { nexusKeyFor } from "@/lib/nexus/pits-client";
import { usePref } from "@/lib/prefs";
import { authHeader } from "@/lib/supabase";
import type { EventBundle } from "@/lib/tba/types";
import { clearAllianceCrossOffs, crossOffForAlliances } from "./actions";

/**
 * Follows alliance selection while the pick list is open: asks Nexus (then TBA)
 * about every 10 s, keeps the answer on this phone, and crosses off each team
 * that goes onto an alliance, once. A team someone puts back stays put.
 */

const POLL_MS = 10_000;
/** The demo moves faster so you can watch it work. */
const DEMO_POLL_MS = 4_000;

const storedKey = (eventKey: string) => `alliances:${eventKey}`;
const handledKey = (eventKey: string) => `alliances:handled:${eventKey}`;
const demoKey = (eventKey: string) => `alliances:demoStart:${eventKey}`;

async function getJson(url: string): Promise<AlliancesResponse | null> {
  try {
    const res = await fetch(url, { headers: await authHeader(), cache: "no-store" });
    return res.ok ? ((await res.json()) as AlliancesResponse) : null;
  } catch {
    return null;
  }
}

/** What the server (or the demo) says right now. Null: couldn't ask. */
async function fetchAlliances(eventKey: string, bundle: EventBundle): Promise<Omit<StoredAlliances, "checkedAt" | "eventKey"> | null> {
  if (isDemo()) {
    const start = await getMeta<number>(demoKey(eventKey));
    if (!start) return { source: null, alliances: [] };
    const seeds = [...bundle.rankings].sort((a, b) => a.rank - b.rank).map((r) => Number(r.team_key.slice(3)));
    const byEpa = bundle.teams
      .map((t) => t.team_number)
      .sort((a, b) => (bundle.epa[b]?.total ?? 0) - (bundle.epa[a]?.total ?? 0) || a - b);
    const steps = Math.floor((Date.now() - start) / DEMO_POLL_MS) + 1;
    return { source: "nexus", alliances: demoSelection(seeds, byEpa, Math.min(steps, DEMO_SELECTION_MOVES)) };
  }
  if (!navigator.onLine) return null;
  const nexusKey = nexusKeyFor(eventKey, await db.settings.get("team"));
  const nexus = await getJson(`/api/nexus/alliances?event=${encodeURIComponent(nexusKey)}`);
  // Nexus fills in during selection, usually ahead of TBA. Only ask TBA when Nexus has nothing.
  const tba = hasAlliances(nexus?.alliances) ? null : await getJson(`/api/tba/alliances?key=${encodeURIComponent(eventKey)}`);
  if (!nexus && !tba) return null;
  const picked = pickSource(nexus?.alliances, tba?.alliances);
  return picked ?? { source: null, alliances: [] };
}

const running = new Set<string>();

/** One poll: ask, keep the answer, cross off whoever is new on an alliance. */
async function tick(eventKey: string, bundle: EventBundle) {
  if (running.has(eventKey)) return;
  running.add(eventKey);
  try {
    const got = await fetchAlliances(eventKey, bundle);
    if (!got) return;
    const before = await getMeta<StoredAlliances>(storedKey(eventKey));
    // An empty answer never wipes alliances we already saw (a source can blank out for a moment).
    const keep = !hasAlliances(got.alliances) && hasAlliances(before?.alliances) ? before! : null;
    const stored: StoredAlliances = keep
      ? { ...keep, checkedAt: Date.now() }
      : { eventKey, source: got.source, alliances: got.alliances, checkedAt: Date.now() };
    await setMeta(storedKey(eventKey), stored);
    if (!hasAlliances(stored.alliances)) return;

    const entries = await db.picks.where("eventKey").equals(eventKey).toArray();
    const handled = (await getMeta<number[]>(handledKey(eventKey))) ?? [];
    const plan = planCrossOffs(stored.alliances, entries, handled);
    if (plan.cross.length) await crossOffForAlliances(eventKey, plan.cross);
    if (plan.handled.length !== handled.length) await setMeta(handledKey(eventKey), plan.handled);
  } finally {
    running.delete(eventKey);
  }
}

export interface AllianceFollow {
  /** This phone's switch. On unless someone turned it off. */
  on: boolean;
  setOn: (on: boolean) => void;
  /** Worth showing: alliances are out, or playoffs haven't started. */
  relevant: boolean;
  online: boolean;
  stored: StoredAlliances | null;
  /** Team -> its alliance seat, from the last answer. */
  seats: ReadonlyMap<number, { alliance: number; slot: number }>;
  /** Demo mode only: a made-up selection you can start and stop. */
  demo: { running: boolean; toggle: () => void } | null;
}

export function useAllianceFollow(eventKey: string | null | undefined, bundle: EventBundle | null | undefined): AllianceFollow {
  const [on, setOn] = usePref("followAlliances", true);
  const online = useOnline();
  const demoMode = isDemo();
  const stored = useLiveQuery(
    async () => (eventKey ? ((await getMeta<StoredAlliances>(storedKey(eventKey))) ?? null) : null),
    [eventKey],
  );
  const demoStart = useLiveQuery(
    async () => (eventKey && demoMode ? ((await getMeta<number>(demoKey(eventKey))) ?? null) : null),
    [eventKey, demoMode],
  );

  const started = useMemo(() => (bundle ? playoffsStarted(bundle.matches) : false), [bundle]);
  const relevant = !!bundle && shouldFollow(stored?.alliances, started);
  const active = on && relevant && !!eventKey && (online || demoMode);

  useEffect(() => {
    if (!active || !eventKey || !bundle) return;
    const run = () => {
      if (document.visibilityState === "visible") void tick(eventKey, bundle).catch(() => {});
    };
    run();
    const id = setInterval(run, demoMode ? DEMO_POLL_MS : POLL_MS);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("online", run);
    };
    // demoStart: starting the demo asks again right away.
  }, [active, eventKey, bundle, demoMode, demoStart]);

  const toggleDemo = useCallback(() => {
    if (!eventKey) return;
    void (async () => {
      if (demoStart) {
        await db.meta.bulkDelete([demoKey(eventKey), storedKey(eventKey), handledKey(eventKey)]);
        await clearAllianceCrossOffs(eventKey);
      } else {
        await setMeta(demoKey(eventKey), Date.now());
        if (!on) setOn(true);
      }
    })();
  }, [eventKey, demoStart, on, setOn]);

  const seatMap = useMemo(() => seats(stored?.alliances ?? []), [stored]);

  return {
    on,
    setOn,
    relevant,
    online,
    stored: stored ?? null,
    seats: seatMap,
    demo: demoMode ? { running: !!demoStart, toggle: toggleDemo } : null,
  };
}
