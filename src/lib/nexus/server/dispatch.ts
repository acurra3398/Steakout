import "server-only";
import { supabaseAdmin } from "@/lib/server/admin";
import { pushPayload, slackText, type ShiftAlert } from "../message";
import { normalizeStatus } from "../normalize";
import { planAlerts, type PlanAssignment } from "../plan";
import { DEFAULT_HEADS_UP_MIN, nexusEventUrl, type NexusRawStatus } from "../types";
import { deliverMessages, type Channel, type Delivery } from "./deliver";

export type { Channel, Delivery };

/**
 * dispatch(status): decides who to tell and tells them. Called by the webhook and
 * by the status route whenever it fetches Nexus, so alerts still go out without
 * the webhook as long as someone has the app open.
 *
 * Every alert is claimed first with an insert into notifications_sent that does
 * nothing on conflict; only a claim that inserted a row is sent. Webhook, polling
 * and repeats can all run at once and nobody hears twice.
 */

export interface SettingsRow {
  event_key: string | null;
  nexus_alerts: boolean | null;
  nexus_event_key: string | null;
  nexus_heads_up_min: number | null;
}

export interface AlertConfig {
  on: boolean;
  /** Nexus's event key. */
  nexusKey: string;
  /** TBA's event key: assignments and match keys use it. */
  tbaKey: string;
  headsUpMs: number;
}

/** The head scout's alert settings, with defaults for nulls. Null when no event is picked. */
export function alertConfig(row: SettingsRow | null): AlertConfig | null {
  if (!row?.event_key) return null;
  const minutes = Math.min(120, Math.max(1, Math.round(row.nexus_heads_up_min ?? DEFAULT_HEADS_UP_MIN)));
  return {
    on: row.nexus_alerts !== false,
    nexusKey: (row.nexus_event_key?.trim() || row.event_key).toLowerCase(),
    tbaKey: row.event_key,
    headsUpMs: minutes * 60_000,
  };
}

export interface ClaimRow {
  event_key: string;
  scout_id: string;
  match_key: string;
  kind: "shift";
  sent_at: number;
}

export interface DispatchDeps {
  settings(): Promise<SettingsRow | null>;
  assignments(tbaKey: string): Promise<PlanAssignment[]>;
  members(): Promise<{ id: string; via: string }[]>;
  /** insert … on conflict do nothing returning: only the rows that were new. */
  claim(rows: ClaimRow[]): Promise<Pick<ClaimRow, "scout_id" | "match_key">[]>;
  /** Every channel failed: forget the claim so the next run tries again. */
  release(row: ClaimRow): Promise<void>;
  markChannels(row: ClaimRow, channels: Channel[]): Promise<void>;
  deliver(
    alerts: ShiftAlert[],
    members: Map<string, { id: string; via: string }>,
    ctx: { origin: string; nexusUrl: string; now: number },
  ): Promise<Delivery[]>;
}

export interface DispatchResult {
  planned: number;
  sent: number;
  skipped?: "no event" | "alerts off" | "other event";
}

export async function dispatch(
  raw: NexusRawStatus,
  opts: { origin: string; now?: number; deps?: DispatchDeps },
): Promise<DispatchResult> {
  const deps = opts.deps ?? supabaseDeps();
  const now = opts.now ?? Date.now();
  const config = alertConfig(await deps.settings());
  if (!config) return { planned: 0, sent: 0, skipped: "no event" };
  if (!config.on) return { planned: 0, sent: 0, skipped: "alerts off" };
  if (raw.eventKey.toLowerCase() !== config.nexusKey) return { planned: 0, sent: 0, skipped: "other event" };

  const status = normalizeStatus(raw, config.tbaKey);
  if (!status) return { planned: 0, sent: 0 };
  const [assignments, members] = await Promise.all([deps.assignments(config.tbaKey), deps.members()]);
  const active = new Map(members.map((m) => [m.id, m]));
  const planned = planAlerts({
    status,
    assignments: assignments.filter((a) => active.has(a.scoutId)),
    now,
    headsUpMs: config.headsUpMs,
  });
  if (!planned.length) return { planned: 0, sent: 0 };

  const rows = new Map<ShiftAlert, ClaimRow>(
    planned.map((a) => [a, { event_key: a.eventKey, scout_id: a.scoutId, match_key: a.shiftKey, kind: "shift", sent_at: now }]),
  );
  const claimed = await deps.claim([...rows.values()]);
  const won = planned.filter((a) => claimed.some((c) => c.scout_id === a.scoutId && c.match_key === a.shiftKey));
  if (!won.length) return { planned: planned.length, sent: 0 };

  const deliveries = await deps.deliver(won, active, { origin: opts.origin, nexusUrl: nexusEventUrl(raw.eventKey), now });
  await Promise.all(
    won.map((a, i) => {
      const d = deliveries[i] ?? { channels: [], attempted: 0 };
      const row = rows.get(a)!;
      if (d.attempted > 0 && d.channels.length === 0) return deps.release(row);
      return d.channels.length ? deps.markChannels(row, d.channels) : Promise.resolve();
    }),
  );
  return { planned: planned.length, sent: won.length };
}

/* ---------- the real thing: Supabase, Web Push, Slack ---------- */

const CLAIM_CONFLICT = "event_key,scout_id,match_key,kind";

export function supabaseDeps(): DispatchDeps {
  const sb = supabaseAdmin();
  return {
    async settings() {
      const { data, error } = await sb
        .from("settings")
        .select("event_key, nexus_alerts, nexus_event_key, nexus_heads_up_min")
        .eq("id", "team")
        .maybeSingle<SettingsRow>();
      if (error) throw new Error(`Reading settings failed (is the Nexus migration run?): ${error.message}`);
      return data;
    },
    async assignments(tbaKey) {
      const { data, error } = await sb
        .from("assignments")
        .select("match_key, station, scout_id")
        .eq("event_key", tbaKey)
        .is("deleted_at", null);
      if (error) throw new Error(`Reading assignments failed: ${error.message}`);
      return (data ?? []).map((r) => ({ matchKey: r.match_key, station: r.station, scoutId: r.scout_id }));
    },
    async members() {
      const { data, error } = await sb.from("members").select("id, via").is("removed_at", null);
      if (error) throw new Error(`Reading members failed: ${error.message}`);
      return data ?? [];
    },
    async claim(rows) {
      const { data, error } = await sb
        .from("notifications_sent")
        .upsert(rows, { onConflict: CLAIM_CONFLICT, ignoreDuplicates: true })
        .select("scout_id, match_key");
      if (error) throw new Error(`Claiming alerts failed: ${error.message}`);
      return data ?? [];
    },
    async release(row) {
      const { error } = await sb
        .from("notifications_sent")
        .delete()
        .eq("event_key", row.event_key)
        .eq("scout_id", row.scout_id)
        .eq("match_key", row.match_key)
        .eq("kind", row.kind);
      if (error) console.warn("Couldn't release an alert:", error.message);
    },
    async markChannels(row, channels) {
      const { error } = await sb
        .from("notifications_sent")
        .update({ channels })
        .eq("event_key", row.event_key)
        .eq("scout_id", row.scout_id)
        .eq("match_key", row.match_key)
        .eq("kind", row.kind);
      if (error) console.warn("Couldn't note alert channels:", error.message);
    },
    deliver: deliverAlerts,
  };
}

/** Shift alerts as push and Slack messages, through the shared delivery code. */
export function deliverAlerts(
  alerts: ShiftAlert[],
  members: Map<string, { id: string; via: string }>,
  ctx: { origin: string; nexusUrl: string; now: number },
): Promise<Delivery[]> {
  return deliverMessages(
    alerts.map((a) => ({
      memberId: a.scoutId,
      push: pushPayload(a),
      slack: slackText(a, ctx),
      // Keep it queued until the match starts, if the phone is off for a bit.
      ttlSeconds: a.first.startAt ? (a.first.startAt - ctx.now) / 1000 + 300 : 30 * 60,
    })),
    members,
  );
}
