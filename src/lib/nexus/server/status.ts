import "server-only";
import type { NexusRawStatus } from "../types";
import { CACHE_MS, createCache, fetchNexusEvent } from "./api";
import { acceptStatus, readState } from "./state";

/**
 * The newest status we can get for an event: Nexus's API, or the last webhook if
 * that's newer (or the API key isn't set). Cached about 15 s per event, so phones
 * polling every 30 s ask Nexus a few times a minute at most.
 */

export interface Latest {
  raw: NexusRawStatus | null;
  error: string | null;
  lastWebhookAt: number | null;
}

const cache = createCache<Latest>(CACHE_MS);

/** `fresh` is true when this call went to Nexus, which is when alerts get checked. */
export function latestStatus(key: string): { value: Promise<Latest>; fresh: boolean } {
  return cache.get(key, () => load(key));
}

async function load(key: string): Promise<Latest> {
  const [fetched, stored] = await Promise.all([
    fetchNexusEvent(key),
    readState(key).catch((e: unknown) => {
      console.warn(e instanceof Error ? e.message : "Reading nexus_state failed");
      return null;
    }),
  ]);
  let raw = stored?.raw ?? null;
  let error: string | null = null;
  if (fetched.ok) {
    if (!raw || fetched.raw.dataAsOfTime > raw.dataAsOfTime) {
      raw = fetched.raw;
      await acceptStatus(fetched.raw, "poll").catch((e: unknown) =>
        console.warn(e instanceof Error ? e.message : "Saving the Nexus status failed"),
      );
    }
  } else if (!(raw && !process.env.NEXUS_API_KEY)) {
    // Webhook-only setups (no API key) are fine as long as a webhook has arrived.
    error = fetched.error;
  }
  return { raw, error, lastWebhookAt: stored?.webhookAt ?? null };
}
