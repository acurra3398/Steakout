import "server-only";
import { supabaseAdmin } from "@/lib/server/admin";
import type { DayRole } from "@/lib/model";
import { deliverMessages, type Delivery, type OutMessage } from "@/lib/nexus/server/deliver";
import { dayMessage, daySignature, type DaySendResult } from "./plan";

export type { DaySendResult };

/**
 * "Send to everyone" for one event day. Each person with a plan for the day gets
 * their own status by push (and Slack, if set up). A send only reaches people
 * whose message changed since they were last told, unless `force`.
 */

export interface PlanRow {
  memberId: string;
  role: DayRole;
  note: string | null;
}

export interface DaySendDeps {
  plan(eventKey: string, day: string): Promise<PlanRow[]>;
  members(): Promise<{ id: string; via: string }[]>;
  /** public.claim_day_notices: the member ids whose signature changed (or all, with force). */
  claim(rows: { event_key: string; day: string; member_id: string; signature: string }[], force: boolean): Promise<string[]>;
  /** Forget what we told them, so the next send retries. */
  release(eventKey: string, day: string, memberId: string): Promise<void>;
  deliver(messages: OutMessage[], members: Map<string, { id: string; via: string }>): Promise<Delivery[]>;
}

export async function sendDay(
  input: { eventKey: string; day: string; by: string | null; force: boolean; origin: string },
  deps: DaySendDeps = supabaseDaySendDeps(),
): Promise<DaySendResult> {
  const [plan, members] = await Promise.all([deps.plan(input.eventKey, input.day), deps.members()]);
  const active = new Map(members.map((m) => [m.id, m]));
  const rows = plan.filter((r) => active.has(r.memberId));
  if (!rows.length) return { sent: 0, appOnly: 0, unchanged: 0, failed: 0 };

  const won = new Set(
    await deps.claim(
      rows.map((r) => ({
        event_key: input.eventKey,
        day: input.day,
        member_id: r.memberId,
        signature: daySignature({ role: r.role, by: input.by, note: r.note }),
      })),
      input.force,
    ),
  );
  const targets = rows.filter((r) => won.has(r.memberId));
  const messages: OutMessage[] = targets.map((r) => {
    const { title, body } = dayMessage({ day: input.day, role: r.role, by: input.by, note: r.note });
    return {
      memberId: r.memberId,
      push: { title, body, at: null, url: "/", tag: `day:${input.day}` },
      slack: `*${title}.* ${body.replace(/Open Steakout/, `<${input.origin}/|Open Steakout>`)}`,
      ttlSeconds: 3 * 24 * 60 * 60,
    };
  });
  const deliveries = targets.length ? await deps.deliver(messages, active) : [];

  const result: DaySendResult = { sent: 0, appOnly: 0, unchanged: rows.length - targets.length, failed: 0 };
  await Promise.all(
    targets.map(async (r, i) => {
      const d = deliveries[i] ?? { channels: [], attempted: 0 };
      if (d.channels.length) result.sent++;
      else if (d.attempted === 0) result.appOnly++;
      else {
        result.failed++;
        await deps.release(input.eventKey, input.day, r.memberId);
      }
    }),
  );
  return result;
}

export function supabaseDaySendDeps(): DaySendDeps {
  const sb = supabaseAdmin();
  return {
    async plan(eventKey, day) {
      const { data, error } = await sb
        .from("scouting_days")
        .select("member_id, role, note")
        .eq("event_key", eventKey)
        .eq("day", day)
        .is("deleted_at", null);
      if (error) throw new Error(`Reading the day plan failed (is the scouting days migration run?): ${error.message}`);
      return (data ?? []).map((r) => ({ memberId: r.member_id, role: r.role, note: r.note }));
    },
    async members() {
      const { data, error } = await sb.from("members").select("id, via").is("removed_at", null);
      if (error) throw new Error(`Reading members failed: ${error.message}`);
      return data ?? [];
    },
    async claim(rows, force) {
      const { data, error } = await sb.rpc("claim_day_notices", { p_rows: rows, p_force: force });
      if (error) throw new Error(`claim_day_notices failed: ${error.message}`);
      return ((data ?? []) as { member_id: string }[]).map((r) => r.member_id);
    },
    async release(eventKey, day, memberId) {
      const { error } = await sb
        .from("day_notices")
        .delete()
        .eq("event_key", eventKey)
        .eq("day", day)
        .eq("member_id", memberId);
      if (error) console.warn("Couldn't release a day notice:", error.message);
    },
    deliver: deliverMessages,
  };
}
