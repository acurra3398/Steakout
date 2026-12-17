import Dexie, { type EntityTable } from "dexie";
import type {
  Assignment,
  Checkin,
  Correction,
  DayAck,
  MatchVideo,
  Member,
  Note,
  Photo,
  PickEntry,
  PitReport,
  PrescoutAssignment,
  Report,
  ScoutingDay,
  Settings,
  SyncedTable,
} from "./model";
import type { EventBundle, TeamSeason } from "./tba/types";

/** A synced record as kept on the device. dirty: 1 means it still has to be pushed. */
export type Local<T> = T & { dirty: 0 | 1 };

/** A Dexie row without its local-only `dirty` flag. */
export function withoutDirty<T extends object>(row: T): Omit<T, "dirty"> {
  const copy = { ...row } as T & { dirty?: unknown };
  delete copy.dirty;
  return copy;
}

export interface PhotoBlob {
  id: string; // same id as the Photo record
  /** JPEG bytes. An ArrayBuffer where the browser can't keep Blobs in IndexedDB (Safari private tabs). */
  blob: Blob | ArrayBuffer;
}

export interface Meta {
  key: string;
  value: unknown;
}

export class SteakoutDB extends Dexie {
  reports!: EntityTable<Local<Report>, "id">;
  corrections!: EntityTable<Local<Correction>, "id">;
  pit!: EntityTable<Local<PitReport>, "id">;
  photos!: EntityTable<Local<Photo>, "id">;
  notes!: EntityTable<Local<Note>, "id">;
  assignments!: EntityTable<Local<Assignment>, "id">;
  prescout!: EntityTable<Local<PrescoutAssignment>, "id">;
  checkins!: EntityTable<Local<Checkin>, "id">;
  videos!: EntityTable<Local<MatchVideo>, "id">;
  picks!: EntityTable<Local<PickEntry>, "id">;
  members!: EntityTable<Local<Member>, "id">;
  settings!: EntityTable<Local<Settings>, "id">;
  days!: EntityTable<Local<ScoutingDay>, "id">;
  dayAcks!: EntityTable<Local<DayAck>, "id">;

  /** Downloaded TBA + EPA data per event. */
  events!: EntityTable<EventBundle, "key">;
  /** Pre-scouting data: one team's season. Key: [team+year]. */
  seasons!: Dexie.Table<TeamSeason, [number, number]>;
  /** Photos taken on this device that haven't uploaded yet. */
  photoBlobs!: EntityTable<PhotoBlob, "id">;
  /** Device id, signed-in member, sync cursors. */
  meta!: EntityTable<Meta, "key">;

  constructor(name = "steakout") {
    super(name);
    this.version(1).stores({
      reports: "id, eventKey, matchKey, team, scoutId, dirty, [eventKey+team]",
      corrections: "id, eventKey, targetId, dirty",
      pit: "id, eventKey, team, dirty, [eventKey+team]",
      photos: "id, eventKey, team, dirty, [eventKey+team]",
      notes: "id, eventKey, kind, team, matchKey, reportId, dirty",
      assignments: "id, eventKey, matchKey, scoutId, dirty",
      prescout: "id, eventKey, scoutId, dirty",
      checkins: "id, eventKey, dirty",
      videos: "id, eventKey, dirty",
      picks: "id, eventKey, dirty",
      members: "id, dirty",
      settings: "id, dirty",
      events: "key",
      seasons: "[team+year], team",
      photoBlobs: "id",
      meta: "key",
    });
    // Scouting days: the head scout's plan per person per event day, and each person's "Got it".
    this.version(2).stores({
      days: "id, eventKey, memberId, dirty",
      dayAcks: "id, eventKey, memberId, dirty",
    });
  }

  table_<T extends SyncedTable>(name: T) {
    return this[name] as unknown as Dexie.Table<Local<Record<string, unknown>> & { id: string; updatedAt: number }, string>;
  }
}

export const db = new SteakoutDB();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value });
}

/** A stable id for this device, made once. */
export async function deviceId(): Promise<string> {
  let id = await getMeta<string>("deviceId");
  if (!id) {
    id = crypto.randomUUID();
    await setMeta("deviceId", id);
  }
  return id;
}

/**
 * Save a record made or changed on this device: stamps updatedAt, marks it
 * dirty so the next sync pushes it, and never lets an older write win.
 */
export async function saveLocal<T extends SyncedTable>(
  table: T,
  record: Record<string, unknown> & { id: string },
): Promise<void> {
  const t = db.table_(table);
  const now = Date.now();
  await db.transaction("rw", t, async () => {
    const existing = await t.get(record.id);
    const updatedAt = existing && existing.updatedAt >= now ? existing.updatedAt + 1 : now;
    await t.put({ ...record, updatedAt, dirty: 1 });
  });
}

/**
 * Merge a record that came from somewhere else (the server, a QR code).
 * Newer updatedAt wins; an equal one is the same write, so nothing changes.
 * Returns true if the record was new or newer.
 */
export async function mergeRemote<T extends SyncedTable>(
  table: T,
  record: Record<string, unknown> & { id: string; updatedAt: number },
  opts: { dirty?: 0 | 1 } = {},
): Promise<boolean> {
  const t = db.table_(table);
  return db.transaction("rw", t, async () => {
    const existing = await t.get(record.id);
    if (existing && existing.updatedAt >= record.updatedAt) return false;
    await t.put({ ...record, dirty: opts.dirty ?? 0 });
    return true;
  });
}
