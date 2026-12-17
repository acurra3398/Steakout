import type { GameConfig, Station, TapRef } from "@/game/types";
import { seekTarget, type PlannedVideo } from "@/lib/video";

/**
 * Pure logic for the clip player: what each piece of evidence is (which robot,
 * which match, which moment) and where the video should be.
 */

/**
 * A moment with no tap behind it: the start of a match, or where something
 * usually happens in a match where nothing was tapped.
 */
export interface MomentInput {
  matchKey: string;
  team: number;
  /** Tenths of a second into the match. */
  t: number;
  label?: string | null;
  station?: Station | null;
}

/** What the player takes: taps (the proof) or bare moments. */
export type PlayItem = TapRef | MomentInput;

export const isTapRef = (x: PlayItem): x is TapRef => "reportId" in x && "tap" in x;

/** One stop in the player, fully resolved. */
export interface Moment {
  /** Unique within one play list. */
  key: string;
  matchKey: string;
  team: number;
  station: Station | null;
  /** Tenths of a second into the match, after corrections. */
  t: number;
  /** What happened: the action's label ("Climb failed"), or the moment's own. */
  label: string | null;
  reportId: string | null;
  /** Position of the item it came from in the list given to the player. */
  item: number;
}

/** The parts of a report (after corrections) the player needs. */
export interface ReportLike {
  id: string;
  matchKey: string;
  team: number;
  station: Station;
  taps: { c: string }[];
}

/** The label for a tap code: "Climb failed". Null for a code the game no longer has. */
export function actionLabel(game: GameConfig, code: string | undefined): string | null {
  if (!code) return null;
  return game.actions.find((a) => a.code === code)?.label ?? null;
}

/**
 * Turns evidence into moments. Taps whose report isn't on this device are
 * left out. A bare moment gets its station from `stationFor` when it has none.
 */
export function resolveMoments(
  items: PlayItem[],
  reports: Map<string, ReportLike>,
  game: GameConfig,
  stationFor: (matchKey: string, team: number) => Station | null,
): Moment[] {
  const out: Moment[] = [];
  items.forEach((item, i) => {
    if (isTapRef(item)) {
      const r = reports.get(item.reportId);
      if (!r) return;
      out.push({
        key: `${item.reportId}:${item.tap}:${i}`,
        matchKey: r.matchKey,
        team: r.team,
        station: r.station,
        t: item.t,
        label: actionLabel(game, r.taps[item.tap]?.c),
        reportId: r.id,
        item: i,
      });
    } else {
      out.push({
        key: `${item.matchKey}:${item.team}:${item.t}:${i}`,
        matchKey: item.matchKey,
        team: item.team,
        station: item.station ?? stationFor(item.matchKey, item.team),
        t: item.t,
        label: item.label ?? null,
        reportId: null,
        item: i,
      });
    }
  });
  return out;
}

/** The moment to open on: the first one that came from item `startItem` or later. */
export function startMoment(moments: Moment[], startItem: number): number {
  const i = moments.findIndex((m) => m.item >= startItem);
  return i === -1 ? Math.max(0, moments.length - 1) : i;
}

/** Seconds of video to keep playing after a tapped moment before "Play all" moves on. */
export const CLIP_TAIL = 4;
/** In "Play all", a next clip this close ahead on the same video plays on without a jump. */
const JOIN_GAP = 2;

/** Where a clip starts and ends in its video, in seconds. */
export function clipWindow(video: Pick<PlannedVideo, "startSeconds">, t: number, leadIn: number) {
  return { from: seekTarget(video, t, leadIn), to: video.startSeconds + t / 10 + CLIP_TAIL };
}

export interface Advance {
  index: number;
  /** False: the video is already there (or about to be), so don't jump. */
  seek: boolean;
}

/**
 * "Play all": called while the video plays. Returns where to go next, the same
 * index while the current clip is still running, or null when the list is done.
 *
 * Taps close together in one match play as one stretch of video: when the next
 * clip starts within a couple of seconds of where the video is, the index moves
 * on without a jump. Clips the video has already played through are skipped,
 * and so are moments whose match has no video.
 */
export function advance(
  moments: Moment[],
  plan: Record<string, PlannedVideo>,
  index: number,
  time: number,
  leadIn: number,
): Advance | null {
  const cur = moments[index];
  const v = cur ? plan[cur.matchKey] : undefined;
  if (cur && v && time < clipWindow(v, cur.t, leadIn).to) return { index, seek: false };
  for (let j = index + 1; j < moments.length; j++) {
    const vj = plan[moments[j].matchKey];
    if (!vj) continue;
    const w = clipWindow(vj, moments[j].t, leadIn);
    if (v && vj.videoId === v.videoId && w.from <= time + JOIN_GAP) {
      if (w.to <= time) continue; // already played through it
      return { index: j, seek: false };
    }
    return { index: j, seek: true };
  }
  return null;
}

/** The first moment at or after `from` whose match has a video. */
export function nextWithVideo(moments: Moment[], plan: Record<string, PlannedVideo>, from: number): number | null {
  for (let j = from; j < moments.length; j++) if (plan[moments[j].matchKey]) return j;
  return null;
}
