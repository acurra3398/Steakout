import { compareMatchKeys } from "@/lib/format";
import type { ShiftAlert } from "./message";
import { matchesByKey, nexusTeamAt } from "./normalize";
import type { NexusMatch, NexusStatus } from "./types";

/**
 * Who to tell, and when. Pure functions of the Nexus status, the assignments and
 * the clock, shared by the server (alerts) and the app (the banner).
 *
 * A shift is a run of one scout's assignments in match order. Sitting out one
 * match doesn't end a shift: nobody leaves the stands for eight minutes.
 * Each shift gets one alert, keyed by its first match, sent when that match is
 * within the head scout's heads-up time or starts queuing, whichever is first.
 */

export interface PlanAssignment {
  matchKey: string;
  station: string;
  scoutId: string;
}

export interface Shift {
  scoutId: string;
  /** In match order, one per match. */
  matches: PlanAssignment[];
}

/** Matches a scout can sit out without their shift ending. */
export const SHIFT_GAP = 1;
/** A match whose estimated start is this far past has started. */
export const STARTED_AFTER_MS = 60_000;
/** A shift whose first match started up to this long ago, unalerted, still gets its alert. */
export const LATE_WINDOW_MS = 10 * 60_000;

/** Every match key we know of, in playing order. */
export function matchOrder(status: NexusStatus | null, assignments: PlanAssignment[]): string[] {
  const keys = new Set<string>();
  for (const m of status?.matches ?? []) if (m.matchKey) keys.add(m.matchKey);
  for (const a of assignments) keys.add(a.matchKey);
  return [...keys].sort(compareMatchKeys);
}

/** Splits each scout's assignments into shifts. */
export function groupShifts(assignments: PlanAssignment[], order: string[]): Shift[] {
  const index = new Map(order.map((k, i) => [k, i]));
  const byScout = new Map<string, PlanAssignment[]>();
  for (const a of assignments) {
    if (!index.has(a.matchKey)) continue;
    const list = byScout.get(a.scoutId) ?? [];
    // One robot per scout per match: a second station in the same match is a mistake.
    if (!list.some((x) => x.matchKey === a.matchKey)) list.push(a);
    byScout.set(a.scoutId, list);
  }
  const shifts: Shift[] = [];
  for (const [scoutId, list] of byScout) {
    list.sort((a, b) => index.get(a.matchKey)! - index.get(b.matchKey)!);
    let current: PlanAssignment[] = [];
    for (const a of list) {
      const prev = current.at(-1);
      if (prev && index.get(a.matchKey)! - index.get(prev.matchKey)! > SHIFT_GAP + 1) {
        shifts.push({ scoutId, matches: current });
        current = [];
      }
      current.push(a);
    }
    if (current.length) shifts.push({ scoutId, matches: current });
  }
  return shifts;
}

/** When the match should start: Nexus's start estimate, or its on-field time. */
export const startOf = (m: NexusMatch) => m.times.start ?? m.times.onField;

/** The match is on the field or past it. */
export function hasStarted(m: NexusMatch, now: number): boolean {
  if (m.status && /field|complete|finish|done|played/i.test(m.status)) return true;
  const start = startOf(m);
  return start != null && start < now - STARTED_AFTER_MS;
}

/** The match has been called to queue (or is past that). */
export function isQueued(m: NexusMatch, status: NexusStatus, order: Map<string, number>): boolean {
  if (m.times.queuedAt != null) return true;
  if (m.status && /now queuing|on deck|field/i.test(m.status)) return true;
  if (status.nowQueuingKey && m.matchKey) {
    const q = order.get(status.nowQueuingKey);
    const here = order.get(m.matchKey);
    if (q != null && here != null && q >= here) return true;
  }
  return false;
}

export interface PlanInput {
  status: NexusStatus;
  assignments: PlanAssignment[];
  now: number;
  headsUpMs: number;
}

/**
 * The alerts due now. Repeats are expected: the caller dedupes on
 * (event, scout, shiftKey, "shift"), so planning twice never sends twice.
 */
export function planAlerts({ status, assignments, now, headsUpMs }: PlanInput): ShiftAlert[] {
  const order = matchOrder(status, assignments);
  const index = new Map(order.map((k, i) => [k, i]));
  const nexus = matchesByKey(status);
  const alerts: ShiftAlert[] = [];

  for (const shift of groupShifts(assignments, order)) {
    // Skip matches that already started; a scout who missed the start still needs the rest.
    const left = shift.matches.filter((a) => {
      const m = nexus.get(a.matchKey);
      return !m || !hasStarted(m, now);
    });
    const target = left[0];
    if (!target) continue;
    const m = nexus.get(target.matchKey);
    if (!m) continue; // Nexus doesn't list it: no times to go by.
    // The shift already began without an alert (nothing was running then). Tell them
    // now if it began recently; if it began long ago they're surely in the stands.
    let late = false;
    if (target !== shift.matches[0]) {
      const began = nexus.get(shift.matches[0].matchKey);
      const beganAt = began ? startOf(began) : null;
      if (beganAt == null || now - beganAt > LATE_WINDOW_MS) continue;
      late = true;
    }
    const start = startOf(m);
    const due = late || isQueued(m, status, index) || (start != null && start - headsUpMs <= now);
    if (!due) continue;
    alerts.push({
      eventKey: status.tbaEventKey,
      scoutId: shift.scoutId,
      shiftKey: shift.matches[0].matchKey,
      matches: left.map((a) => ({
        matchKey: a.matchKey,
        short: nexus.get(a.matchKey)?.short.replace(/ replay$/, "") ?? a.matchKey,
        station: a.station,
      })),
      first: {
        matchKey: target.matchKey,
        short: m.short.replace(/ replay$/, ""),
        station: target.station,
        team: nexusTeamAt(m, target.station),
        startAt: start,
      },
    });
  }
  return alerts;
}

export interface NextUp {
  assignment: PlanAssignment;
  match: NexusMatch;
  startAt: number | null;
  queued: boolean;
  /** Inside the heads-up time or queuing: time to go. */
  due: boolean;
}

/**
 * The banner: this scout's next match on Nexus that hasn't started. `due` says
 * whether it's time to show it. Pass only assignments not scouted yet.
 */
export function nextUp(
  status: NexusStatus,
  mine: PlanAssignment[],
  now: number,
  headsUpMs: number,
): NextUp | null {
  const order = matchOrder(status, mine);
  const index = new Map(order.map((k, i) => [k, i]));
  const nexus = matchesByKey(status);
  const sorted = [...mine].sort((a, b) => (index.get(a.matchKey) ?? 0) - (index.get(b.matchKey) ?? 0));
  for (const a of sorted) {
    const m = nexus.get(a.matchKey);
    if (!m || hasStarted(m, now)) continue;
    const startAt = startOf(m);
    const queued = isQueued(m, status, index);
    return { assignment: a, match: m, startAt, queued, due: queued || (startAt != null && startAt - headsUpMs <= now) };
  }
  return null;
}
