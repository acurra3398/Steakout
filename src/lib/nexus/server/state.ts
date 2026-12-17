import "server-only";
import { supabaseAdmin } from "@/lib/server/admin";
import { parseRawStatus, type NexusRawMatch, type NexusRawStatus } from "../types";

/**
 * The newest Nexus status per event, in public.nexus_state. Webhooks repeat and
 * arrive out of order, so only a newer dataAsOfTime replaces what's stored
 * (public.nexus_accept does the compare in one statement).
 */

export interface StoredState {
  raw: NexusRawStatus | null;
  webhookAt: number | null;
}

/** Store the status if it's newer than what we have. True when it was. */
export async function acceptStatus(raw: NexusRawStatus, source: "poll" | "webhook"): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("nexus_accept", {
    p_event_key: raw.eventKey.toLowerCase(),
    p_as_of: Math.round(raw.dataAsOfTime),
    p_status: raw,
    p_source: source,
  });
  if (error) throw new Error(`nexus_accept failed: ${error.message}`);
  return data === true;
}

export async function readState(eventKey: string): Promise<StoredState> {
  const { data, error } = await supabaseAdmin()
    .from("nexus_state")
    .select("status, webhook_at")
    .eq("event_key", eventKey.toLowerCase())
    .maybeSingle<{ status: unknown; webhook_at: number | string | null }>();
  if (error) throw new Error(`Reading nexus_state failed: ${error.message}`);
  return {
    raw: data ? parseRawStatus(data.status) : null,
    webhookAt: data?.webhook_at == null ? null : Number(data.webhook_at),
  };
}

/**
 * The match status webhook sends one match at a time. Fold it into the stored
 * status, so either kind of Nexus webhook works.
 */
export function mergeMatch(
  stored: NexusRawStatus | null,
  update: { eventKey: string; dataAsOfTime: number; match: NexusRawMatch },
): NexusRawStatus {
  const matches = [...(stored?.matches ?? [])];
  const i = matches.findIndex((m) => m.label === update.match.label);
  if (i >= 0) matches[i] = update.match;
  else matches.push(update.match);
  const queuing = update.match.status && /now queuing/i.test(update.match.status);
  return {
    eventKey: update.eventKey,
    dataAsOfTime: update.dataAsOfTime,
    nowQueuing: queuing ? update.match.label : (stored?.nowQueuing ?? null),
    matches,
  };
}
