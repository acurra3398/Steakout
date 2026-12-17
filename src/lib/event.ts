"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import type { Settings } from "./model";
import { authHeader } from "./supabase";
import type { EventBundle, TbaVideo, TeamEpa, TeamSeason } from "./tba/types";
import { tbaVideoFor } from "./video";
import { DEMO_EVENT } from "./demo";
import { refreshPits } from "./nexus/pits-client";

/** What the head scout set for everyone. Undefined while loading. */
export function useSettings(): Settings | null | undefined {
  return useLiveQuery(async () => (await db.settings.get("team")) ?? null, []);
}

export function useEventKey(): string | null | undefined {
  const s = useSettings();
  return s === undefined ? undefined : (s?.eventKey ?? null);
}

/** The downloaded event, or null if it isn't on this device yet. */
export function useBundle(eventKey: string | null | undefined): EventBundle | null | undefined {
  return useLiveQuery(async () => (eventKey ? ((await db.events.get(eventKey)) ?? null) : null), [eventKey]);
}

/** The current event's bundle in one call. */
export function useCurrentEvent() {
  const eventKey = useEventKey();
  const bundle = useBundle(eventKey);
  return { eventKey, bundle, loading: eventKey === undefined || bundle === undefined };
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: await authHeader() });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

export type DownloadStep = "event" | "seasons" | "done";

/**
 * Download an event to this device: teams, schedule, results, OPR, EPA, and
 * every team's season so far for pre-scouting. Keeps the old copy if anything fails.
 */
export async function downloadEvent(
  eventKey: string,
  opts: { seasons?: boolean; onStep?: (s: DownloadStep) => void } = {},
): Promise<EventBundle> {
  opts.onStep?.("event");
  const bundle = await getJson<EventBundle>(`/api/tba/event?key=${encodeURIComponent(eventKey)}`);
  const previous = await db.events.get(eventKey);
  // Keep our own EPA estimate when Statbotics is down.
  if (!Object.keys(bundle.epa).length && previous) bundle.epa = previous.epa;
  await db.events.put(bundle);
  // Pit addresses from Nexus ride along, without holding up the download.
  void refreshPits(eventKey, { force: true });

  if (opts.seasons !== false) {
    opts.onStep?.("seasons");
    const { seasons, epa } = await getJson<{ seasons: TeamSeason[]; epa: Record<number, TeamEpa> }>(
      `/api/tba/seasons?event=${encodeURIComponent(eventKey)}`,
    );
    await db.seasons.bulkPut(seasons);
    if (!Object.keys(bundle.epa).length) {
      bundle.epa = epa;
      await db.events.put(bundle);
    }
  }
  opts.onStep?.("done");
  return bundle;
}

const FRESH_MS = 5 * 60_000;
const SEASONS_FRESH_MS = 6 * 60 * 60_000;

/** Refresh the event if it's missing or older than five minutes. Quietly does nothing offline. */
export async function refreshEventIfStale(eventKey: string) {
  if (!navigator.onLine || eventKey === DEMO_EVENT) return;
  const existing = await db.events.get(eventKey);
  if (existing && Date.now() - existing.fetched.tba < FRESH_MS) return;
  const anySeason = existing ? await db.seasons.where("team").equals(existing.teams[0]?.team_number ?? -1).first() : null;
  const needSeasons = !anySeason || Date.now() - anySeason.fetchedAt > SEASONS_FRESH_MS;
  await downloadEvent(eventKey, { seasons: needSeasons });
}

/** Check just this match for newly published footage, keeping the rest of the event intact. */
export async function refreshMatchVideo(eventKey: string, matchKey: string) {
  if (eventKey === DEMO_EVENT || !matchKey.startsWith(eventKey + "_")) return;
  const videos = await getJson<TbaVideo[]>(`/api/tba/video?key=${encodeURIComponent(matchKey)}`);
  if (!tbaVideoFor({ videos })) return;
  await db.transaction("rw", db.events, async () => {
    const bundle = await db.events.get(eventKey);
    const match = bundle?.matches.find((m) => m.key === matchKey);
    if (!bundle || !match) return;
    match.videos = videos;
    await db.events.put(bundle);
  });
}
