import "server-only";
import { parseRawStatus, type NexusRawStatus, type NexusSetup } from "../types";

/**
 * Server-side reads from the FRC Nexus API v1. The key (NEXUS_API_KEY) lives only
 * in the server env and never reaches a phone.
 */

const BASE = "https://frc.nexus/api/v1";
const TIMEOUT_MS = 6_000;
/** Every phone polls every 30 s; Nexus gets asked at most once per 15 s per event. */
export const CACHE_MS = 15_000;

export type NexusFetch = { ok: true; raw: NexusRawStatus } | { ok: false; error: string };

/** One GET /event/{key}. Errors come back as messages a head scout can act on. */
export async function fetchNexusEvent(key: string, fetcher: typeof fetch = fetch): Promise<NexusFetch> {
  const apiKey = process.env.NEXUS_API_KEY;
  if (!apiKey) return { ok: false, error: "The server has no Nexus API key yet. Set NEXUS_API_KEY (frc.nexus/api)." };
  let res: Response;
  try {
    res = await fetcher(`${BASE}/event/${encodeURIComponent(key)}`, {
      headers: { "Nexus-Api-Key": apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "Couldn't reach frc.nexus. Showing the last status we have." };
  }
  if (res.status === 404) return { ok: false, error: `Nexus has no event ${key}. Check the Nexus event key.` };
  if (res.status === 401 || res.status === 403)
    return { ok: false, error: "Nexus turned down the server's API key. Check NEXUS_API_KEY." };
  if (!res.ok) return { ok: false, error: `Nexus answered HTTP ${res.status}. Trying again shortly.` };
  const raw = parseRawStatus(await res.json().catch(() => null));
  if (!raw) return { ok: false, error: "Nexus sent something we couldn't read." };
  return { ok: true, raw };
}

export type NexusGet = { ok: true; body: unknown } | { ok: false; notFound: boolean; error: string };

/**
 * GET another Nexus path for an event, like "/event/2027mnbt/pits". `notFound` is
 * true on a 404: Nexus has nothing there (no pit map, no alliances yet).
 */
export async function nexusGet(path: string, fetcher: typeof fetch = fetch): Promise<NexusGet> {
  const apiKey = process.env.NEXUS_API_KEY;
  if (!apiKey) return { ok: false, notFound: false, error: "The server has no Nexus API key yet. Set NEXUS_API_KEY (frc.nexus/api)." };
  let res: Response;
  try {
    res = await fetcher(`${BASE}${path}`, {
      headers: { "Nexus-Api-Key": apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return { ok: false, notFound: false, error: "Couldn't reach frc.nexus. Try again in a minute." };
  }
  if (res.status === 404) return { ok: false, notFound: true, error: "Nexus has nothing there yet." };
  if (res.status === 401 || res.status === 403)
    return { ok: false, notFound: false, error: "Nexus turned down the server's API key. Check NEXUS_API_KEY." };
  if (!res.ok) return { ok: false, notFound: false, error: `Nexus answered HTTP ${res.status}. Trying again shortly.` };
  const body: unknown = await res.json().catch(() => undefined);
  if (body === undefined) return { ok: false, notFound: false, error: "Nexus sent something we couldn't read." };
  return { ok: true, body };
}

/** Which pieces the server has. Booleans only. */
export function nexusSetup(): NexusSetup {
  return {
    nexusKey: Boolean(process.env.NEXUS_API_KEY),
    webhookToken: Boolean(process.env.NEXUS_WEBHOOK_TOKEN),
    push: Boolean(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT,
    ),
    slack: Boolean(process.env.SLACK_BOT_TOKEN),
  };
}

/**
 * A small time-based cache that shares one in-flight load per key. Lives in this
 * server instance's memory, like the team-code rate limiter.
 */
export function createCache<T>(ttlMs: number) {
  const entries = new Map<string, { at: number; value: Promise<T> }>();
  return {
    /** The cached value, or a new load. `fresh` is true when this call started the load. */
    get(key: string, load: () => Promise<T>, now = Date.now()): { value: Promise<T>; fresh: boolean } {
      const hit = entries.get(key);
      if (hit && now - hit.at < ttlMs) return { value: hit.value, fresh: false };
      const value = load();
      entries.set(key, { at: now, value });
      // A failed load shouldn't stick around.
      value.catch(() => entries.get(key)?.value === value && entries.delete(key));
      if (entries.size > 50) for (const [k, e] of entries) if (now - e.at >= ttlMs) entries.delete(k);
      return { value, fresh: true };
    },
    clear: () => entries.clear(),
  };
}
