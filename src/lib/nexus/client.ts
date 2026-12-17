"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { db, getMeta, setMeta } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { useSettings } from "@/lib/event";
import type { Settings } from "@/lib/model";
import { authHeader } from "@/lib/supabase";
import { demoNexusRaw } from "./demo";
import { normalizeStatus } from "./normalize";
import {
  DEFAULT_HEADS_UP_MIN,
  parseNexusKey,
  type NexusSetup,
  type NexusStatus,
  type NexusStatusResponse,
} from "./types";

/**
 * The event's Nexus status on this phone. One poller for the whole app asks
 * /api/nexus/status every 30 s while the app is visible and online, and keeps
 * the last answer in Dexie, so the banner and Home still show it with no signal
 * (with its "as of" time).
 */

export interface StoredNexus {
  /** Nexus event key and TBA event key this was fetched for. */
  key: string;
  tbaKey: string;
  status: NexusStatus | null;
  error: string | null;
  lastWebhookAt: number | null;
  setup: NexusSetup | null;
  /** When this phone last heard from the server. */
  checkedAt: number;
}

const META = "nexus";
const DEMO_ANCHOR = "nexus:demoAnchor";
const POLL_MS = 30_000;

export interface NexusConfig {
  on: boolean;
  key: string;
  tbaKey: string;
  headsUpMs: number;
  headsUpMin: number;
}

/** The head scout's Nexus settings with defaults filled in. Null with no event. */
export function nexusConfig(settings: Settings | null | undefined): NexusConfig | null {
  if (!settings?.eventKey) return null;
  const tbaKey = settings.eventKey;
  const key = parseNexusKey(settings.nexusEventKey) ?? parseNexusKey(tbaKey) ?? tbaKey.toLowerCase();
  const headsUpMin = settings.nexusHeadsUpMin ?? DEFAULT_HEADS_UP_MIN;
  return { on: settings.nexusAlerts !== false, key, tbaKey, headsUpMin, headsUpMs: headsUpMin * 60_000 };
}

/* ---------- the poller ---------- */

let active: { id: string; key: string; tbaKey: string; refs: number; stop: () => void } | null = null;
let inflight: Promise<void> | null = null;

async function pollOnce(key: string, tbaKey: string): Promise<void> {
  const previous = await getMeta<StoredNexus>(META);
  const same = previous && previous.key === key && previous.tbaKey === tbaKey ? previous : null;

  if (isDemo()) {
    const bundle = await db.events.get(tbaKey);
    if (!bundle) return;
    let anchor = await getMeta<number>(DEMO_ANCHOR);
    if (!anchor) {
      anchor = Date.now();
      await setMeta(DEMO_ANCHOR, anchor);
    }
    const now = Date.now();
    const stored: StoredNexus = {
      key,
      tbaKey,
      status: normalizeStatus(demoNexusRaw(bundle, anchor, now), tbaKey),
      error: null,
      lastWebhookAt: now - 2 * 60_000,
      setup: { nexusKey: true, webhookToken: true, push: true, slack: false },
      checkedAt: now,
    };
    await setMeta(META, stored);
    return;
  }

  if (!navigator.onLine) return;
  let body: NexusStatusResponse;
  try {
    const res = await fetch(`/api/nexus/status?event=${encodeURIComponent(key)}&tba=${encodeURIComponent(tbaKey)}`, {
      headers: await authHeader(),
      cache: "no-store",
    });
    if (!res.ok) return; // Signed out or not on the team: keep what we have.
    body = (await res.json()) as NexusStatusResponse;
  } catch {
    return; // No signal: keep the last status.
  }
  await setMeta(META, {
    key,
    tbaKey,
    // A failed fetch keeps the last status we had for this event.
    status: body.status ?? same?.status ?? null,
    error: body.error,
    lastWebhookAt: body.lastWebhookAt ?? same?.lastWebhookAt ?? null,
    setup: body.setup,
    checkedAt: Date.now(),
  } satisfies StoredNexus);
}

/** Ask now (skipped if a request is already going). */
export function refreshNexus(): Promise<void> {
  if (!active) return Promise.resolve();
  if (!inflight) {
    const { key, tbaKey } = active;
    inflight = pollOnce(key, tbaKey)
      .catch(() => {})
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

function start(key: string, tbaKey: string) {
  const tick = () => {
    if (document.visibilityState === "visible") void refreshNexus();
  };
  const id = setInterval(tick, POLL_MS);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("online", tick);
  active = {
    id: `${key}|${tbaKey}`,
    key,
    tbaKey,
    refs: 0,
    stop: () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", tick);
    },
  };
  tick();
}

function subscribe(key: string, tbaKey: string): () => void {
  const id = `${key}|${tbaKey}`;
  if (active?.id !== id) {
    active?.stop();
    start(key, tbaKey);
  }
  const mine = active!;
  mine.refs++;
  return () => {
    if (active !== mine) return;
    if (--mine.refs <= 0) {
      mine.stop();
      active = null;
    }
  };
}

/* ---------- the hook ---------- */

export interface UseNexus {
  config: NexusConfig | null;
  /** The last status for this event, or null if there's none yet. Undefined while loading. */
  data: StoredNexus | null | undefined;
}

/**
 * The current event's Nexus status, kept fresh while any component using it is
 * on screen. Works offline from the last answer.
 */
export function useNexus(): UseNexus {
  const settings = useSettings();
  const config = nexusConfig(settings);
  const key = config?.key ?? null;
  const tbaKey = config?.tbaKey ?? null;

  useEffect(() => {
    if (!key || !tbaKey) return;
    return subscribe(key, tbaKey);
  }, [key, tbaKey]);

  const stored = useLiveQuery(async () => (await getMeta<StoredNexus>(META)) ?? null, []);
  const data =
    stored === undefined ? undefined : stored && stored.key === key && stored.tbaKey === tbaKey ? stored : null;
  return { config, data };
}
