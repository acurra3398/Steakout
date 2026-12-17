"use client";

/**
 * Writes for the pick list. Each one reads the team's row fresh from Dexie and
 * changes only its own field, so it never undoes a change that just arrived from
 * another phone. Then it pushes right away (pushNow) so other screens see it in
 * about a second, and the sync loop covers anything that didn't go.
 */
import { ALLIANCE_BOT, RESTORED, type CrossOff } from "@/lib/alliances";
import { db, saveLocal } from "@/lib/db";
import { newId, pickId, type Member, type Note, type PickEntry, type Settings } from "@/lib/model";
import {
  NOT_RANKED,
  planAppend,
  planMove,
  planMoveAfter,
  sortRanked,
  type PickAction,
  type RankWrite,
} from "@/lib/picks";
import { pushNow, refreshPending, requestSync, save } from "@/lib/sync";

type Me = Pick<Member, "id" | "name">;

/** A Dexie row without its device-only `dirty` flag. */
function clean<T extends { dirty: 0 | 1 }>(row: T): Omit<T, "dirty"> {
  const copy: Partial<T> = { ...row };
  delete copy.dirty;
  return copy as Omit<T, "dirty">;
}

/** The team's row as it is on this device now, or a blank one. */
async function rowFor(eventKey: string, team: number): Promise<PickEntry> {
  const id = pickId(eventKey, team);
  const existing = await db.picks.get(id);
  const blank: PickEntry = {
    id,
    updatedAt: 0,
    deletedAt: null,
    eventKey,
    team,
    rank: NOT_RANKED,
    dnp: false,
    picked: false,
    updatedBy: null,
    lastAction: null,
  };
  if (!existing) return blank;
  return { ...blank, ...clean(existing), deletedAt: null };
}

/** Save several rows in one transaction (one redraw), then send them. */
async function saveRows(rows: PickEntry[]) {
  if (!rows.length) return;
  await db.transaction("rw", db.picks, async () => {
    for (const row of rows) await saveLocal("picks", row);
  });
  await refreshPending();
  requestSync();
  void pushNow("picks");
}

/**
 * Apply rank writes from planMove/planAppend. The first write is the team the
 * person acted on; the rest are tied neighbours getting fresh keys.
 */
export async function writeRanks(eventKey: string, writes: RankWrite[], me: Me, action: PickAction) {
  const rows: PickEntry[] = [];
  for (const w of writes) {
    const row = await rowFor(eventKey, w.team);
    if (row.rank === w.rank) continue;
    rows.push({ ...row, rank: w.rank, updatedBy: me.id, lastAction: action });
  }
  await saveRows(rows);
}

/** The list as it is on this device right now. */
async function rankedNow(eventKey: string): Promise<PickEntry[]> {
  const rows = await db.picks.where("eventKey").equals(eventKey).toArray();
  return sortRanked(rows.filter((r) => !r.deletedAt));
}

/**
 * Move a team (or add one that isn't ranked) to a 0-based place, or right under
 * another team (null: the top). Worked out against the list as it is now, so a
 * change that arrived a moment ago is respected.
 */
export async function moveTeam(
  eventKey: string,
  team: number,
  to: { index: number } | { after: number | null },
  me: Me,
): Promise<number> {
  const ranked = await rankedNow(eventKey);
  const was = ranked.some((e) => e.team === team);
  const writes = "index" in to ? planMove(ranked, team, to.index) : planMoveAfter(ranked, team, to.after);
  await writeRanks(eventKey, writes, me, was ? "moved" : "added");
  const after = await rankedNow(eventKey);
  return after.findIndex((e) => e.team === team) + 1;
}

/** Add teams to the bottom in this order: one, or "everyone left, by EPA". */
export async function appendTeams(eventKey: string, teams: number[], me: Me, action: "added" | "seeded") {
  await writeRanks(eventKey, planAppend(await rankedNow(eventKey), teams), me, action);
}

/** Take a team off the list. Its marks and notes stay. */
export async function unrank(eventKey: string, team: number, me: Me): Promise<string | null> {
  const row = await rowFor(eventKey, team);
  if (row.rank === NOT_RANKED) return null;
  await saveRows([{ ...row, rank: NOT_RANKED, updatedBy: me.id, lastAction: "removed" }]);
  // Its old key, to undo with. The same key puts it back in the same place.
  return row.rank;
}

/**
 * Cross off or put back, mark or clear do not pick. Putting back a team that's on
 * an alliance (or that the app crossed off by itself) saves "restored", so no
 * phone crosses it off automatically again. Do not pick also takes the team off the
 * ranking in the same write; the old rank comes back so an undo can restore its place.
 * Clearing do not pick leaves it unranked, to be placed again.
 */
export async function setMark(
  eventKey: string,
  team: number,
  mark: "dnp" | "picked",
  on: boolean,
  me: Me,
  opts: { onAlliance?: boolean } = {},
): Promise<string | null> {
  const row = await rowFor(eventKey, team);
  if (row[mark] === on) return null;
  const restored = mark === "picked" && !on && (opts.onAlliance || row.updatedBy === ALLIANCE_BOT);
  const action: PickAction =
    mark === "dnp" ? (on ? "dnp" : "undnp") : on ? "picked" : restored ? "restored" : "unpicked";
  const dropRank = mark === "dnp" && on && row.rank !== NOT_RANKED;
  await saveRows([{ ...row, [mark]: on, ...(dropRank ? { rank: NOT_RANKED } : {}), updatedBy: me.id, lastAction: action }]);
  return dropRank ? row.rank : null;
}

/**
 * Cross off teams that went onto an alliance, as the app rather than a person.
 * Reads each row fresh and skips any that someone crossed off meanwhile.
 */
export async function crossOffForAlliances(eventKey: string, crosses: CrossOff[]) {
  const rows: PickEntry[] = [];
  for (const c of crosses) {
    const row = await rowFor(eventKey, c.team);
    if (row.picked || row.lastAction === RESTORED) continue;
    rows.push({ ...row, picked: true, updatedBy: ALLIANCE_BOT, lastAction: c.lastAction });
  }
  await saveRows(rows);
  return rows.length;
}

/** Demo only: put back every team the app crossed off, so a demo selection can run again. */
export async function clearAllianceCrossOffs(eventKey: string) {
  const rows = await db.picks.where("eventKey").equals(eventKey).toArray();
  await saveRows(
    rows
      .filter((r) => r.updatedBy === ALLIANCE_BOT && r.picked)
      .map((r) => ({ ...clean(r), picked: false, lastAction: null })),
  );
}

export async function addPickNote(eventKey: string, team: number, body: string, me: Me) {
  const note: Note = {
    id: newId(),
    updatedAt: 0,
    deletedAt: null,
    eventKey,
    kind: "pick",
    team,
    matchKey: null,
    reportId: null,
    body: body.trim(),
    authorId: me.id,
    authorName: me.name,
    resolvedAt: null,
    createdAt: Date.now(),
  };
  await save("notes", note);
  void pushNow("notes");
}

/** Soft delete, or bring it back. */
export async function setNoteDeleted(noteId: string, deleted: boolean) {
  const note = await db.notes.get(noteId);
  if (!note) return;
  await save("notes", { ...clean(note), deletedAt: deleted ? Date.now() : null });
  void pushNow("notes");
}

/** Head scouts only (settings is head-scout-only in the database too). */
export async function setPicksLock(eventKey: string, me: Me, locked: boolean) {
  const settings = await db.settings.get("team");
  if (!settings) return;
  const row = clean(settings);
  const lock: Settings["picksLock"] = locked ? { eventKey, by: me.id, name: me.name, at: Date.now() } : null;
  await save("settings", { ...row, picksLock: lock, updatedBy: me.id });
  void pushNow("settings");
}
