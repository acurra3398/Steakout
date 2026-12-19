import { z } from "zod";

/**
 * Every record that syncs. The same shapes live in Dexie (camelCase, this file)
 * and Supabase (snake_case columns; see supabase/migrations). Rules:
 *
 * - `id` is made on the device that creates the record (crypto.randomUUID),
 *   or derived from a natural key (`${eventKey}:${team}`) when there can only
 *   be one. Saving the same id twice overwrites, so syncing twice by QR or by
 *   internet never makes a duplicate.
 * - `updatedAt` is the device clock in ms. The newer write wins, on the phone
 *   and in the database (a trigger ignores older writes).
 * - Deleting sets `deletedAt` so the delete syncs too. Nothing is hard-deleted.
 * - Scout reports never change after they are submitted. Head-scout changes are
 *   separate `Correction` rows applied when stats are computed, so every
 *   override can be undone and the original is always there.
 */

export const Station = z.enum(["red1", "red2", "red3", "blue1", "blue2", "blue3"]);

const base = {
  id: z.string().min(1),
  updatedAt: z.number(),
  deletedAt: z.number().nullable().optional(),
};

export const Tap = z.object({
  /** Tenths of a second since the scout pressed Start. */
  t: z.number().int().min(0),
  /** Action code from the game config. */
  c: z.string().length(2),
  /** Robot spot on the field map, 0-1000 along the field length and width. */
  x: z.number().int().min(0).max(1000).optional(),
  y: z.number().int().min(0).max(1000).optional(),
  /** 1 when the scout undid this tap. Kept so undo is visible in review. */
  u: z.literal(1).optional(),
  /** How long a held button was held, in tenths (a robot shooting). `t` is when it started. */
  d: z.number().int().min(1).max(3000).optional(),
});
export type Tap = z.infer<typeof Tap>;

export const Report = z.object({
  ...base,
  eventKey: z.string(),
  matchKey: z.string(),
  team: z.number().int(),
  station: Station,
  scoutId: z.string(),
  scoutName: z.string(),
  deviceId: z.string(),
  /** Game config key, so old reports keep their meaning after a game swap. */
  game: z.string(),
  /** Wall clock (ms) when the scout pressed Start. */
  startedAt: z.number(),
  taps: z.array(Tap),
  /** Pre- and post-match answers, plus optional liveNotes (see live-notes.ts). */
  fields: z.record(z.string(), z.unknown()),
  noShow: z.boolean(),
  createdAt: z.number(),
  submittedAt: z.number().nullable(),
});
export type Report = z.infer<typeof Report>;

export const CorrectionKind = z.enum([
  /** Stop counting this report. value: null */
  "discard",
  /** Move every tap by value tenths of a second (scout started the timer late or early). */
  "shift",
  /** The scout watched a different robot. value: team number */
  "team",
  /** Replace one answer. value: { field, value } */
  "field",
  /** Mark as unreliable but keep counting. value: null; note says why */
  "flag",
]);
export type CorrectionKind = z.infer<typeof CorrectionKind>;

export const Correction = z.object({
  ...base,
  eventKey: z.string(),
  /** The report it changes. */
  targetId: z.string(),
  kind: CorrectionKind,
  value: z.unknown(),
  note: z.string().nullable(),
  byId: z.string(),
  byName: z.string(),
  createdAt: z.number(),
});
export type Correction = z.infer<typeof Correction>;

export const PitReport = z.object({
  ...base,
  eventKey: z.string(),
  team: z.number().int(),
  scoutId: z.string(),
  scoutName: z.string(),
  fields: z.record(z.string(), z.unknown()),
  createdAt: z.number(),
});
export type PitReport = z.infer<typeof PitReport>;

export const Photo = z.object({
  ...base,
  eventKey: z.string(),
  team: z.number().int(),
  /** Path in the Supabase storage bucket "photos". Null until uploaded. */
  path: z.string().nullable(),
  scoutId: z.string(),
  scoutName: z.string(),
  caption: z.string().nullable(),
  createdAt: z.number(),
});
export type Photo = z.infer<typeof Photo>;

export const NoteKind = z.enum([
  /** Pre-scouting note on a team. */
  "prescout",
  /** Brief on one of our upcoming matches. */
  "brief",
  /** Free note on a team. */
  "team",
  /** Note on a team in the pick list. */
  "pick",
  /** A scout reporting a mistake in their own report (reportId set). */
  "mistake",
  "relief",
]);
export type NoteKind = z.infer<typeof NoteKind>;

export const Note = z.object({
  ...base,
  eventKey: z.string(),
  kind: NoteKind,
  team: z.number().int().nullable(),
  matchKey: z.string().nullable(),
  reportId: z.string().nullable(),
  body: z.string(),
  authorId: z.string(),
  authorName: z.string(),
  /** For mistakes: the head scout dealt with it. */
  resolvedAt: z.number().nullable(),
  createdAt: z.number(),
});
export type Note = z.infer<typeof Note>;

/** One scout watching one robot in one match. Two rows on one station is double coverage. */
export const Assignment = z.object({
  ...base,
  eventKey: z.string(),
  matchKey: z.string(),
  station: Station,
  scoutId: z.string(),
  setBy: z.string(),
});
export type Assignment = z.infer<typeof Assignment>;

/** A team (or one of our upcoming matches) given to a scout to pre-scout. */
export const PrescoutAssignment = z.object({
  ...base,
  eventKey: z.string(),
  scoutId: z.string(),
  team: z.number().int().nullable(),
  matchKey: z.string().nullable(),
});
export type PrescoutAssignment = z.infer<typeof PrescoutAssignment>;

/** id: `${eventKey}:${scoutId}` */
export const Checkin = z.object({
  ...base,
  eventKey: z.string(),
  scoutId: z.string(),
  present: z.boolean(),
});
export type Checkin = z.infer<typeof Checkin>;

/** id: matchKey. Where the match starts in which YouTube video. */
export const MatchVideo = z.object({
  ...base,
  eventKey: z.string(),
  matchKey: z.string(),
  videoId: z.string(),
  /** Seconds into the video where auto starts. */
  startSeconds: z.number(),
  /** tba: TBA's own per-match video; manual: someone marked it; estimated: worked out from another marked match. */
  source: z.enum(["tba", "manual", "estimated"]),
  setBy: z.string().nullable(),
});
export type MatchVideo = z.infer<typeof MatchVideo>;

/** id: `${eventKey}:${team}`. One row per team in the shared pick list. */
export const PickEntry = z.object({
  ...base,
  eventKey: z.string(),
  team: z.number().int(),
  /** Fractional index: sort ascending. See fractional-indexing. */
  rank: z.string(),
  dnp: z.boolean(),
  /** Picked by another alliance: crossed off for everyone. */
  picked: z.boolean(),
  updatedBy: z.string().nullable(),
  /** What updatedBy did last ("moved", "picked"...; see PickAction in lib/picks). Shown as "Priya moved this". */
  lastAction: z.string().nullable().optional(),
});
export type PickEntry = z.infer<typeof PickEntry>;

export const Role = z.enum(["scout", "lead"]);
export type Role = z.infer<typeof Role>;

/** id: the Supabase auth user id. Written by the server when someone joins. */
export const Member = z.object({
  ...base,
  name: z.string(),
  role: Role,
  via: z.enum(["slack", "code"]),
  avatarUrl: z.string().nullable(),
  removedAt: z.number().nullable(),
  createdAt: z.number(),
});
export type Member = z.infer<typeof Member>;

/** id: "team". What the head scout set for everyone. */
export const Settings = z.object({
  ...base,
  eventKey: z.string().nullable(),
  eventName: z.string().nullable(),
  updatedBy: z.string().nullable(),
  /** A head scout froze the pick list's order for alliance selection. Only counts for that event. */
  picksLock: z
    .object({ eventKey: z.string(), by: z.string(), name: z.string(), at: z.number() })
    .nullable()
    .optional(),
  /** FRC Nexus shift alerts (push, Slack, the in-app banner). Null means on. */
  nexusAlerts: z.boolean().nullable().optional(),
  /** The event's key on frc.nexus when it isn't the same as eventKey. Null: use eventKey. */
  nexusEventKey: z.string().nullable().optional(),
  /** Minutes before a shift's first match to tell the scout. Null: 15. */
  nexusHeadsUpMin: z.number().int().nullable().optional(),
  /** Teams we already know well, for this event: auto-fill watches them only when they play with or against us. */
  skipTeams: z.object({ eventKey: z.string(), teams: z.array(z.number().int()) }).nullable().optional(),
});
export type Settings = z.infer<typeof Settings>;

/** What someone does on one event day. */
export const DayRole = z.enum(["match", "pit", "off"]);
export type DayRole = z.infer<typeof DayRole>;

/** id: `${eventKey}:${day}:${memberId}`. The head scout's plan for one person on one event day. */
export const ScoutingDay = z.object({
  ...base,
  eventKey: z.string(),
  /** YYYY-MM-DD, one of the event's days. */
  day: z.string(),
  memberId: z.string(),
  role: DayRole,
  note: z.string().nullable(),
  setBy: z.string(),
});
export type ScoutingDay = z.infer<typeof ScoutingDay>;

/**
 * id: `${eventKey}:${day}:${memberId}`. A person tapped "Got it" on their plan for
 * the day. Its own table, written by that person, so it never overwrites the plan.
 */
export const DayAck = z.object({
  ...base,
  eventKey: z.string(),
  day: z.string(),
  memberId: z.string(),
  /** The role they saw. If the head scout changes it, the old "Got it" no longer counts. */
  role: DayRole,
  seenAt: z.number(),
});
export type DayAck = z.infer<typeof DayAck>;

/** Synced tables: Dexie table name -> Supabase table name and schema. */
export const SYNCED = {
  reports: { remote: "reports", schema: Report },
  corrections: { remote: "corrections", schema: Correction },
  pit: { remote: "pit_reports", schema: PitReport },
  photos: { remote: "photos", schema: Photo },
  notes: { remote: "notes", schema: Note },
  assignments: { remote: "assignments", schema: Assignment },
  prescout: { remote: "prescout_assignments", schema: PrescoutAssignment },
  checkins: { remote: "checkins", schema: Checkin },
  videos: { remote: "match_videos", schema: MatchVideo },
  picks: { remote: "pick_entries", schema: PickEntry },
  members: { remote: "members", schema: Member },
  settings: { remote: "settings", schema: Settings },
  days: { remote: "scouting_days", schema: ScoutingDay },
  dayAcks: { remote: "scouting_day_acks", schema: DayAck },
} as const;
export type SyncedTable = keyof typeof SYNCED;

/** Tables only the server writes. The app reads them but never pushes them. */
export const READ_ONLY: SyncedTable[] = ["members"];

export const newId = () => crypto.randomUUID();
export const checkinId = (eventKey: string, scoutId: string) => `${eventKey}:${scoutId}`;
export const pickId = (eventKey: string, team: number) => `${eventKey}:${team}`;
/** Same id for a person's plan row and their "Got it" on it. */
export const dayId = (eventKey: string, day: string, memberId: string) => `${eventKey}:${day}:${memberId}`;
