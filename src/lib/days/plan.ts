import type { DayAck, DayRole, ScoutingDay } from "@/lib/model";
import type { EventBundle } from "@/lib/tba/types";

/**
 * Scouting days: the head scout tells each person, before the event, whether they
 * scout matches, scout pits, or are off on each day. Pure helpers, shared by the
 * app, the server and the tests.
 */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 7;

/** The event's days, start_date..end_date (YYYY-MM-DD), at most a week. */
export function eventDays(start: string | null | undefined, end: string | null | undefined): string[] {
  if (!start || !DAY_RE.test(start)) return [];
  const last = end && DAY_RE.test(end) && end >= start ? end : start;
  const days: string[] = [];
  const d = new Date(`${start}T12:00:00Z`);
  while (days.length < MAX_DAYS) {
    const day = d.toISOString().slice(0, 10);
    days.push(day);
    if (day >= last) break;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return days;
}

/** "2027-03-06" → "Saturday". */
export function dayName(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

/** "2027-03-06" → "Mar 6". */
export function dayDate(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** The calendar day (YYYY-MM-DD) of a moment, in a time zone (default: this device's). */
export function dayOf(ms: number, timeZone?: string | null): string {
  try {
    return new Date(ms).toLocaleDateString("en-CA", { timeZone: timeZone ?? undefined });
  } catch {
    return new Date(ms).toLocaleDateString("en-CA");
  }
}

const BE_THERE_EARLY_MS = 15 * 60_000;
const ROUND_MS = 5 * 60_000;

/**
 * When to be in the stands each day: 15 minutes before the day's first scheduled
 * match, rounded down to 5 minutes, in the event's time zone ("8:30 AM").
 * Days with no schedule yet are left out.
 */
export function beThereBy(bundle: EventBundle | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!bundle) return out;
  const tz = bundle.event.timezone ?? undefined;
  const first = new Map<string, number>();
  for (const m of bundle.matches) {
    const t = (m.time ?? m.predicted_time ?? null) as number | null;
    if (t == null) continue;
    const ms = t * 1000;
    const day = dayOf(ms, tz);
    if (!first.has(day) || ms < first.get(day)!) first.set(day, ms);
  }
  for (const [day, ms] of first) {
    const at = Math.floor((ms - BE_THERE_EARLY_MS) / ROUND_MS) * ROUND_MS;
    try {
      out.set(day, new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz }));
    } catch {
      out.set(day, new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
    }
  }
  return out;
}

/** What POST /api/days/send answers. */
export interface DaySendResult {
  /** People told now, by push or Slack. */
  sent: number;
  /** Told now, but with no phone or Slack to reach: they'll see it in the app. */
  appOnly: number;
  /** Already told this exact plan. */
  unchanged: number;
  /** Every channel failed. Sending again retries them. */
  failed: number;
}

/** Short words for a role: "Scouting matches", "Pit scouting", "Off". */
export const ROLE_LABEL: Record<DayRole, string> = {
  match: "Scouting matches",
  pit: "Pit scouting",
  off: "Off",
};

/** What a person is told about one day. */
export function dayMessage(input: { day: string; role: DayRole; by?: string | null; note?: string | null }): {
  title: string;
  body: string;
} {
  const name = dayName(input.day);
  const title =
    input.role === "match"
      ? `${name}: you're scouting matches`
      : input.role === "pit"
        ? `${name}: you're pit scouting`
        : `${name}: you're off scouting`;
  const where =
    input.role === "match"
      ? input.by
        ? `Be in the stands by ${input.by}.`
        : "Your matches will be in Steakout."
      : input.role === "pit"
        ? input.by
          ? `Be at the pits by ${input.by}.`
          : "Your teams will be in Steakout."
        : "No scouting for you that day.";
  const note = input.note?.trim() ? ` ${input.note.trim().replace(/([^.!?])$/, "$1.")}` : "";
  return { title, body: `${where}${note} Open Steakout and tap Got it.` };
}

/** What the person was told, so a re-send only goes to people whose plan changed. */
export function daySignature(input: { role: DayRole; by?: string | null; note?: string | null }): string {
  return JSON.stringify([input.role, input.role === "off" ? null : (input.by ?? null), input.note?.trim() || null]);
}

/**
 * Who a send reaches: everyone with a plan for the day whose message differs from
 * what they were last sent, or everyone with `force`. The server does the same in
 * one statement (public.claim_day_notices); this is its model for tests and the UI.
 */
export function sendTargets<T extends { memberId: string; signature: string }>(
  rows: T[],
  lastSent: Map<string, string>,
  force: boolean,
): T[] {
  return rows.filter((r) => force || lastSent.get(r.memberId) !== r.signature);
}

/** A "Got it" counts only for the role the person saw. */
export function ackCurrent(plan: Pick<ScoutingDay, "role"> | null | undefined, ack: Pick<DayAck, "role" | "deletedAt"> | null | undefined) {
  return Boolean(plan && ack && !ack.deletedAt && ack.role === plan.role);
}

/** Roles for everyone on one day: unchanged people keep theirs, the rest get `role`. */
export function everyone(memberIds: string[], role: DayRole): Map<string, DayRole> {
  return new Map(memberIds.map((id) => [id, role]));
}

/** The day before's roles, for "Copy from Friday". People with no plan that day are left as they are. */
export function copyRoles(from: Pick<ScoutingDay, "memberId" | "role" | "deletedAt">[]): Map<string, DayRole> {
  return new Map(from.filter((r) => !r.deletedAt).map((r) => [r.memberId, r.role]));
}
