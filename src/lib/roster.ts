"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { beThereBy, dayName, dayOf, eventDays, ackCurrent } from "./days/plan";
import { db } from "./db";
import { useCurrentEvent } from "./event";
import { useNow } from "./hooks";
import { dayId, type DayAck, type DayRole, type Member, type ScoutingDay } from "./model";
import { useMe } from "./session";
import { save } from "./sync";

/**
 * Scouting days on this device: who scouts matches, pits, or is off, per event
 * day, and who has seen their plan. Read from Dexie, so it works offline.
 * Pure helpers live in ./days/plan.
 */

export interface RosterEntry {
  member: Member;
  /** The head scout's plan for them that day, or null if there's none yet. */
  plan: ScoutingDay | null;
  ack: DayAck | null;
  /** They tapped "Got it" on their current role. */
  seen: boolean;
}

export interface Roster {
  entries: RosterEntry[];
  /** Member ids by role. People with no plan are in `unset`. */
  match: string[];
  pit: string[];
  off: string[];
  unset: string[];
}

/** The event's days (YYYY-MM-DD), from the downloaded event. Empty until it's downloaded. */
export function useEventDays(): string[] {
  const { bundle } = useCurrentEvent();
  return eventDays(bundle?.event.start_date, bundle?.event.end_date);
}

/**
 * Everyone on the team and their plan for one day, leads included, removed people
 * left out. The day's `match` list is the pool for match assignments.
 * Undefined while loading.
 */
export function useRoster(eventKey: string | null | undefined, day: string | null | undefined): Roster | undefined {
  return useLiveQuery(async () => {
    if (!eventKey || !day) return { entries: [], match: [], pit: [], off: [], unset: [] };
    const [members, plans, acks] = await Promise.all([
      db.members.toArray(),
      db.days.where("eventKey").equals(eventKey).filter((d) => d.day === day && !d.deletedAt).toArray(),
      db.dayAcks.where("eventKey").equals(eventKey).filter((a) => a.day === day && !a.deletedAt).toArray(),
    ]);
    const planBy = new Map(plans.map((p) => [p.memberId, p]));
    const ackBy = new Map(acks.map((a) => [a.memberId, a]));
    const entries = members
      .filter((m) => !m.removedAt && !m.deletedAt)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((member) => {
        const plan = planBy.get(member.id) ?? null;
        const ack = ackBy.get(member.id) ?? null;
        return { member, plan, ack, seen: ackCurrent(plan, ack) };
      });
    const ids = (role: DayRole) => entries.filter((e) => e.plan?.role === role).map((e) => e.member.id);
    return {
      entries,
      match: ids("match"),
      pit: ids("pit"),
      off: ids("off"),
      unset: entries.filter((e) => !e.plan).map((e) => e.member.id),
    };
  }, [eventKey, day]);
}

export interface MyDay {
  day: string;
  /** "Saturday". */
  name: string;
  role: DayRole;
  note: string | null;
  /** "8:30 AM", when the schedule says when matches start that day. */
  by: string | null;
  seen: boolean;
  /** The day is over (by this phone's calendar). */
  past: boolean;
}

/** The signed-in person's plan for each event day that has one, in order. */
export function useMyDays(): MyDay[] | undefined {
  const me = useMe();
  const memberId = me.status === "member" ? me.member.id : null;
  const { eventKey, bundle } = useCurrentEvent();
  const now = useNow(60_000);
  const rows = useLiveQuery(async () => {
    if (!eventKey || !memberId) return null;
    const [plans, acks] = await Promise.all([
      db.days.where("memberId").equals(memberId).filter((d) => d.eventKey === eventKey && !d.deletedAt).toArray(),
      db.dayAcks.where("memberId").equals(memberId).filter((a) => a.eventKey === eventKey).toArray(),
    ]);
    return { plans, acks };
  }, [eventKey, memberId]);
  if (rows === undefined) return undefined;
  if (!rows) return [];
  const by = beThereBy(bundle);
  const today = dayOf(now, bundle?.event.timezone);
  const ackBy = new Map(rows.acks.map((a) => [a.day, a]));
  return rows.plans
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((p) => ({
      day: p.day,
      name: dayName(p.day),
      role: p.role,
      note: p.note,
      by: p.role === "off" ? null : (by.get(p.day) ?? null),
      seen: ackCurrent(p, ackBy.get(p.day)),
      past: p.day < today,
    }));
}

/** "Got it": this person saw their plan for these days. Saved on the phone and synced. */
export async function acknowledgeDays(eventKey: string, memberId: string, days: { day: string; role: DayRole }[]) {
  const now = Date.now();
  for (const d of days) {
    const ack: DayAck = {
      id: dayId(eventKey, d.day, memberId),
      updatedAt: now,
      deletedAt: null,
      eventKey,
      day: d.day,
      memberId,
      role: d.role,
      seenAt: now,
    };
    await save("dayAcks", ack);
  }
}

/** The head scout's plan rows for some people on one day. Returns the records to save. */
export function planRecords(
  eventKey: string,
  day: string,
  roles: Map<string, DayRole>,
  existing: Map<string, ScoutingDay>,
  setBy: string,
  note?: string | null,
): ScoutingDay[] {
  const out: ScoutingDay[] = [];
  const now = Date.now();
  for (const [memberId, role] of roles) {
    const had = existing.get(memberId);
    const nextNote = note === undefined ? (had?.note ?? null) : note?.trim() || null;
    if (had && !had.deletedAt && had.role === role && had.note === nextNote) continue;
    out.push({
      id: dayId(eventKey, day, memberId),
      updatedAt: now,
      deletedAt: null,
      eventKey,
      day,
      memberId,
      role,
      note: nextNote,
      setBy,
    });
  }
  return out;
}
