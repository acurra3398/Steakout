"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useSyncExternalStore } from "react";
import type { Station } from "@/game/types";
import { db, saveLocal } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { newId, type Assignment, type Checkin, type Correction, type CorrectionKind, type Member, type Note, type SyncedTable } from "@/lib/model";
import { refreshPending, requestSync, save } from "@/lib/sync";
import { assignmentId, type AssignRow, type Seat } from "./rotation";

/** Our team. Its partners and opponents get a second scout first. */
export const OUR_TEAM = 686;

/* ---------- online ---------- */

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Whether the browser thinks it's online. For actions that need the server. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** The error to show for a server call. Demo mode has no server keys, so it says that instead. */
export function serverError(e: unknown, inDemo: string): string {
  if (isDemo()) return inDemo;
  return e instanceof Error ? e.message : String(e);
}

/* ---------- reads ---------- */

/** Everyone on the team, removed people included. Leads first, then by name. */
export function useMembers(): Member[] | undefined {
  return useLiveQuery(async () => {
    const all = (await db.members.toArray()).filter((m) => !m.deletedAt);
    return all.sort((a, b) => Number(b.role === "lead") - Number(a.role === "lead") || a.name.localeCompare(b.name));
  }, []);
}

export function useCheckins(eventKey: string | null | undefined): Checkin[] | undefined {
  return useLiveQuery(
    async () => (eventKey ? (await db.checkins.where("eventKey").equals(eventKey).toArray()).filter((c) => !c.deletedAt) : []),
    [eventKey],
  );
}

/** Live (not deleted) assignments at the event. */
export function useAssignments(eventKey: string | null | undefined): Assignment[] | undefined {
  return useLiveQuery(
    async () => (eventKey ? (await db.assignments.where("eventKey").equals(eventKey).toArray()).filter((a) => !a.deletedAt) : []),
    [eventKey],
  );
}

/* ---------- names and days ---------- */

/** First names, with a last initial when two people share one. */
export function shortNames(members: Pick<Member, "id" | "name">[]): Map<string, string> {
  const first = (n: string) => n.trim().split(/\s+/)[0] || n;
  const count = new Map<string, number>();
  for (const m of members) count.set(first(m.name), (count.get(first(m.name)) ?? 0) + 1);
  return new Map(
    members.map((m) => {
      const f = first(m.name);
      const last = m.name.trim().split(/\s+/).slice(1).at(-1);
      return [m.id, (count.get(f) ?? 0) > 1 && last ? `${f} ${last[0]}.` : f];
    }),
  );
}

export function sameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** Checked in, today. A check-in from yesterday doesn't count: events run several days. */
export function hereToday(c: Pick<Checkin, "present" | "updatedAt"> | undefined, now: number): boolean {
  return Boolean(c?.present && sameDay(c.updatedAt, now));
}

/* ---------- writes ---------- */

/** A Dexie row without its local-only `dirty` flag. */
export function withoutDirty<T extends object>(row: T): Omit<T, "dirty"> {
  const copy = { ...row } as T & { dirty?: unknown };
  delete copy.dirty;
  return copy;
}

/** Save many records at once: one pending count and one sync, instead of one per record. */
export async function saveMany(table: SyncedTable, records: (Record<string, unknown> & { id: string })[]) {
  if (!records.length) return;
  const t = db.table_(table);
  await db.transaction("rw", t, async () => {
    for (const r of records) await saveLocal(table, r);
  });
  await refreshPending();
  requestSync();
}

/**
 * Apply assignment changes. Removed rows are soft-deleted so the delete syncs.
 * Added seats use one id per scout, robot and match, so a seat that was removed
 * and comes back reuses its row instead of making a second one.
 */
export async function applySeats(
  eventKey: string,
  setBy: string,
  change: { remove: AssignRow[]; add: Seat[] },
) {
  const now = Date.now();
  const out: (Record<string, unknown> & { id: string })[] = [];
  const removed = new Set<string>();
  for (const row of change.remove) {
    const full = await db.assignments.get(row.id);
    if (!full) continue;
    out.push({ ...withoutDirty(full), deletedAt: now });
    removed.add(row.id);
  }
  for (const seat of change.add) {
    const id = assignmentId(seat.matchKey, seat.station, seat.scoutId);
    if (removed.has(id)) {
      // Same seat removed and added in one go (a duplicate row was cleaned up): keep it.
      const i = out.findIndex((r) => r.id === id);
      if (i >= 0) out.splice(i, 1);
      continue;
    }
    const record: Assignment = { id, updatedAt: now, deletedAt: null, eventKey, matchKey: seat.matchKey, station: seat.station as Station, scoutId: seat.scoutId, setBy };
    out.push(record);
  }
  await saveMany("assignments", out);
}

/** The slot a correction fills: one per kind, and one per field for field changes. */
export const correctionSlot = (c: Pick<Correction, "kind" | "value">) =>
  c.kind === "field" && c.value && typeof c.value === "object" && "field" in c.value
    ? `field:${String((c.value as { field: unknown }).field)}`
    : c.kind;

/**
 * Save a head-scout correction. Live corrections in the same slot are
 * soft-deleted, so there's one per slot and Undo goes back to the scout's original.
 */
export async function addCorrection(
  c: { eventKey: string; targetId: string; kind: CorrectionKind; value: unknown; note: string | null; byId: string; byName: string },
  existing: Correction[],
) {
  const now = Date.now();
  const record: Correction = { ...c, id: newId(), updatedAt: now, deletedAt: null, createdAt: now };
  const slot = correctionSlot(record);
  const replaced = existing
    .filter((x) => !x.deletedAt && x.targetId === c.targetId && correctionSlot(x) === slot)
    .map((x) => ({ ...withoutDirty(x), deletedAt: now }));
  await saveMany("corrections", [...replaced, record]);
}

/** Undo a correction: soft-delete it, so the undo syncs too. */
export async function undoCorrection(c: Correction) {
  await save("corrections", { ...withoutDirty(c), deletedAt: Date.now() });
}

/** Head-scout feedback on one report, for the scout who sent it. */
export async function addMistakeNote(n: Pick<Note, "eventKey" | "team" | "matchKey" | "reportId" | "body" | "authorId" | "authorName">) {
  const now = Date.now();
  await save("notes", { ...n, id: newId(), kind: "mistake", resolvedAt: null, createdAt: now, deletedAt: null } satisfies Omit<Note, "updatedAt">);
}

export async function setNoteResolved(n: Note, resolved: boolean) {
  await save("notes", { ...withoutDirty(n), resolvedAt: resolved ? Date.now() : null });
}
