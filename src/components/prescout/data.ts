"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db, saveLocal, type Local } from "@/lib/db";
import type { Member, Note, PrescoutAssignment } from "@/lib/model";
import { refreshPending, requestSync } from "@/lib/sync";

/*
 * Pre-scouting assignments. One row per team and one per match, with ids made
 * from the natural key, so handing a team to someone else changes the same row
 * and syncing twice never makes a second one. Taking a team back is a soft
 * delete. Only head scouts can write these (RLS), so only their screens do.
 */

export const prescoutTeamId = (eventKey: string, team: number) => `${eventKey}:team:${team}`;
export const prescoutMatchId = (eventKey: string, matchKey: string) => `${eventKey}:match:${matchKey}`;

type Row = Local<PrescoutAssignment>;

export interface PrescoutIndex {
  rows: Row[];
  /** The newest live row per team. */
  byTeam: Map<number, Row>;
  /** The newest live row per match. */
  byMatch: Map<string, Row>;
}

export function indexPrescout(rows: Row[]): PrescoutIndex {
  const byTeam = new Map<number, Row>();
  const byMatch = new Map<string, Row>();
  for (const r of rows) {
    if (r.deletedAt) continue;
    if (r.team != null) {
      const prev = byTeam.get(r.team);
      if (!prev || r.updatedAt > prev.updatedAt) byTeam.set(r.team, r);
    }
    if (r.matchKey != null) {
      const prev = byMatch.get(r.matchKey);
      if (!prev || r.updatedAt > prev.updatedAt) byMatch.set(r.matchKey, r);
    }
  }
  return { rows, byTeam, byMatch };
}

export function usePrescout(eventKey: string | null | undefined): PrescoutIndex | undefined {
  return useLiveQuery(
    async () => indexPrescout(eventKey ? await db.prescout.where("eventKey").equals(eventKey).toArray() : []),
    [eventKey],
  );
}

/** Current team members, by name. */
export function useMembers(): Member[] | undefined {
  return useLiveQuery(
    async () =>
      (await db.members.toArray())
        .filter((m) => !m.removedAt && !m.deletedAt)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  );
}

/** Live notes of one kind at an event. */
export function useNotes(eventKey: string | null | undefined, kind: Note["kind"]): Note[] | undefined {
  return useLiveQuery(
    async () =>
      eventKey
        ? (await db.notes.where("eventKey").equals(eventKey).toArray()).filter((n) => n.kind === kind && !n.deletedAt)
        : [],
    [eventKey, kind],
  );
}

async function saveAll(records: (Record<string, unknown> & { id: string })[]) {
  if (!records.length) return;
  for (const r of records) await saveLocal("prescout", r);
  await refreshPending();
  requestSync();
}

/** The writes that make `scoutId` (or nobody) own a team or match. */
function ownWrites(
  rows: Row[],
  id: string,
  base: Omit<PrescoutAssignment, "id" | "updatedAt" | "deletedAt" | "scoutId">,
  same: (r: Row) => boolean,
  scoutId: string | null,
  now: number,
) {
  const out: (Record<string, unknown> & { id: string })[] = [];
  // Rows for the same team or match under another id (made elsewhere) step aside.
  for (const r of rows) if (same(r) && !r.deletedAt && r.id !== id) out.push({ ...r, deletedAt: now });
  const mine = rows.find((r) => r.id === id);
  if (scoutId) {
    if (!mine || mine.deletedAt || mine.scoutId !== scoutId) out.push({ id, ...base, scoutId, deletedAt: null });
  } else if (mine && !mine.deletedAt) {
    out.push({ ...mine, deletedAt: now });
  }
  return out;
}

function teamWrites(eventKey: string, rows: Row[], team: number, scoutId: string | null, now: number) {
  return ownWrites(rows, prescoutTeamId(eventKey, team), { eventKey, team, matchKey: null }, (r) => r.team === team, scoutId, now);
}

/** Give a team to a scout, or take it back (null). */
export async function giveTeam(eventKey: string, rows: Row[], team: number, scoutId: string | null) {
  await saveAll(teamWrites(eventKey, rows, team, scoutId, Date.now()));
}

/** Hand one of our matches to a scout for a brief, or take it back (null). */
export async function giveMatch(eventKey: string, rows: Row[], matchKey: string, scoutId: string | null) {
  const writes = ownWrites(
    rows,
    prescoutMatchId(eventKey, matchKey),
    { eventKey, team: null, matchKey },
    (r) => r.matchKey === matchKey,
    scoutId,
    Date.now(),
  );
  await saveAll(writes);
}

/** Save a whole split: every listed team goes to its scout in `next`, or to nobody. */
export async function applySplit(eventKey: string, rows: Row[], teams: number[], next: ReadonlyMap<number, string>) {
  const now = Date.now();
  await saveAll(teams.flatMap((t) => teamWrites(eventKey, rows, t, next.get(t) ?? null, now)));
}
