import type { MatchVideo } from "./model";
import type { EventBundle, TbaMatch } from "./tba/types";

/**
 * Match video: turning pasted links and TBA video keys into "this YouTube
 * video, this many seconds in", and choosing a video for every match.
 *
 * Every stat links to video proof, so each match needs a video and the second
 * where auto starts. In order of trust:
 * 1. manual: a scout marked the start by hand.
 * 2. tba: TBA's own per-match video. A one-match upload starts at 0. When
 *    TBA's key carries ?t= it points into a full-day stream, and that time is
 *    someone's guess at the match start.
 * 3. estimated: worked out from a marked match on the same stream, using how
 *    far apart the two matches were actually played.
 */

export interface YouTubeRef {
  videoId: string;
  /** Seconds into the video, when the link had a time. */
  t?: number;
}

/** A match whose start someone marked in a video. */
export interface MarkedVideo {
  matchKey: string;
  videoId: string;
  startSeconds: number;
}

/** A MatchVideo before it's saved (no updatedAt yet). */
export type PlainMatchVideo = Omit<MatchVideo, "updatedAt" | "deletedAt">;

/** What the UI shows for one match. */
export interface PlannedVideo {
  matchKey: string;
  videoId: string;
  /** Seconds into the video where auto starts. */
  startSeconds: number;
  source: MatchVideo["source"];
  /** The start is a guess: show "Estimated, check it". */
  estimated: boolean;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
/** Paths shaped /<prefix>/<id>. */
const ID_PATHS = new Set(["live", "shorts", "embed", "v", "e"]);

/** Seconds from a YouTube time: "90", "90s", "1h2m3s", "2m". Undefined if it isn't one. */
export function parseTime(raw: string | null | undefined): number | undefined {
  const s = raw?.trim().toLowerCase();
  if (!s) return undefined;
  if (/^\d+(\.\d+)?s?$/.test(s)) return parseFloat(s);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(s);
  if (!m || !(m[1] || m[2] || m[3])) return undefined;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** Time from ?t=, ?start= or #t=. */
function timeFrom(query: URLSearchParams, hash: URLSearchParams): number | undefined {
  return parseTime(query.get("t")) ?? parseTime(query.get("start")) ?? parseTime(hash.get("t"));
}

const ref = (videoId: string, t: number | undefined): YouTubeRef => (t === undefined ? { videoId } : { videoId, t });

/**
 * The video and start time in a pasted YouTube link or a TBA video key.
 * Handles youtu.be/ID, youtube.com/watch?v=ID, /live/ID, /shorts/ID, /embed/ID,
 * m.youtube.com, links without https://, a bare 11-character id, and TBA keys
 * like "ID?t=13276" or "ID#t=1h2m3s". Null for anything else.
 */
export function parseYouTube(input: string | null | undefined): YouTubeRef | null {
  const s = input?.trim();
  if (!s) return null;

  // A bare id, maybe with a time after it (how TBA stores stream links).
  const bare = /^([A-Za-z0-9_-]{11})(?:([?#&])(.*))?$/.exec(s);
  if (bare) {
    const params = new URLSearchParams(bare[3] ?? "");
    return ref(bare[1], timeFrom(params, params));
  }

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  let id: string | null | undefined;
  if (SHORT_HOSTS.has(host)) id = parts[0];
  else if (YOUTUBE_HOSTS.has(host)) {
    if (parts[0] === "watch" || parts.length === 0) id = url.searchParams.get("v");
    else if (ID_PATHS.has(parts[0])) id = parts[1];
  }
  if (!id || !VIDEO_ID.test(id)) return null;
  return ref(id, timeFrom(url.searchParams, new URLSearchParams(url.hash.slice(1))));
}

/**
 * TBA's video for a match: the first YouTube one, as {videoId, t}. A `t`
 * means TBA linked into a full stream, so it's an estimated start, not a
 * one-match upload that starts at 0.
 */
export function tbaVideoFor(match: Pick<TbaMatch, "videos">): YouTubeRef | null {
  for (const v of match.videos ?? []) {
    if (v.type !== "youtube") continue;
    const found = parseYouTube(v.key);
    if (found) return found;
  }
  return null;
}

/** A mark this far in can't be a one-match upload (those run about 3 minutes). */
const STREAM_MIN_SECONDS = 10 * 60;
const SAME_DAY_SECONDS = 12 * 3600;

/**
 * The marked videos that are long streams, which are the only ones we can
 * estimate other matches from. We can't ask YouTube how long a video is
 * offline, so a video counts as a stream when:
 * - the mark is 10 or more minutes in, or
 * - TBA links it with a ?t= (TBA only does that for streams), or
 * - two or more different matches use it (marked or on TBA).
 */
function streamIds(marked: MarkedVideo[], matches: TbaMatch[]): Set<string> {
  const streams = new Set<string>();
  const usedBy = new Map<string, Set<string>>();
  const markUse = (videoId: string, matchKey: string) => {
    const s = usedBy.get(videoId) ?? new Set<string>();
    s.add(matchKey);
    usedBy.set(videoId, s);
  };
  for (const mk of marked) {
    markUse(mk.videoId, mk.matchKey);
    if (mk.startSeconds >= STREAM_MIN_SECONDS) streams.add(mk.videoId);
  }
  for (const m of matches) {
    for (const v of m.videos ?? []) {
      if (v.type !== "youtube") continue;
      const found = parseYouTube(v.key);
      if (!found) continue;
      markUse(found.videoId, m.key);
      if (found.t !== undefined) streams.add(found.videoId);
    }
  }
  for (const [videoId, keys] of usedBy) if (keys.size >= 2) streams.add(videoId);
  return streams;
}

/**
 * Start times for matches nobody marked, from marked matches on a long stream.
 *
 * For each match without its own mark, take the nearest marked match at the
 * same event within 12 hours (by actual_time) whose video is a stream, and
 * assume the stream ran without cuts between them:
 *   start = marked.startSeconds + (match.actual_time - marked.actual_time)
 * Skipped: matches with no actual_time, and estimates before the video starts.
 */
export function estimateStarts(marked: MarkedVideo[], matches: TbaMatch[]): PlainMatchVideo[] {
  const byKey = new Map(matches.map((m) => [m.key, m]));
  const markedKeys = new Set(marked.map((mk) => mk.matchKey));
  const streams = streamIds(marked, matches);

  const anchors = marked
    .flatMap((mk) => {
      const m = byKey.get(mk.matchKey);
      if (!m || m.actual_time == null || !streams.has(mk.videoId)) return [];
      return [{ ...mk, eventKey: m.event_key, time: m.actual_time }];
    })
    // Fixed order so ties always resolve the same way.
    .sort((a, b) => a.time - b.time || (a.matchKey < b.matchKey ? -1 : a.matchKey > b.matchKey ? 1 : 0));

  const out: PlainMatchVideo[] = [];
  for (const m of matches) {
    if (markedKeys.has(m.key) || m.actual_time == null) continue;
    const at = m.actual_time;
    let best: (typeof anchors)[number] | undefined;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const a of anchors) {
      if (a.eventKey !== m.event_key) continue;
      const gap = Math.abs(at - a.time);
      // Strictly closer wins; on a tie the earlier anchor (sorted first) stays.
      if (gap <= SAME_DAY_SECONDS && gap < bestGap) {
        best = a;
        bestGap = gap;
      }
    }
    if (!best) continue;
    const startSeconds = best.startSeconds + (at - best.time);
    if (startSeconds < 0) continue;
    out.push({
      id: m.key,
      eventKey: m.event_key,
      matchKey: m.key,
      videoId: best.videoId,
      startSeconds,
      source: "estimated",
      setBy: null,
    });
  }
  return out;
}

/** A saved mark, as it may come from the videos table. */
export type SavedMark = MarkedVideo & Partial<Pick<MatchVideo, "source" | "deletedAt">>;

/**
 * The video to show for every match that has one, keyed by match key.
 * Per match, in order: a manual mark, then TBA's own video (start 0, or its
 * ?t=), then an estimate from a marked stream.
 *
 * `marked` can be the rows of the videos table: deleted rows are skipped, and
 * so are saved "tba"/"estimated" rows, which this works out again.
 */
export function matchVideoPlan(bundle: Pick<EventBundle, "matches">, marked: SavedMark[]): Record<string, PlannedVideo> {
  const manual = new Map<string, MarkedVideo>();
  for (const mk of marked) {
    if (mk.deletedAt != null) continue;
    if (mk.source && mk.source !== "manual") continue;
    manual.set(mk.matchKey, { matchKey: mk.matchKey, videoId: mk.videoId, startSeconds: mk.startSeconds });
  }
  const estimates = new Map(estimateStarts([...manual.values()], bundle.matches).map((e) => [e.matchKey, e]));

  const plan: Record<string, PlannedVideo> = {};
  for (const m of bundle.matches) {
    const mine = manual.get(m.key);
    if (mine) {
      plan[m.key] = { ...mine, source: "manual", estimated: false };
      continue;
    }
    const tba = tbaVideoFor(m);
    if (tba) {
      plan[m.key] = {
        matchKey: m.key,
        videoId: tba.videoId,
        startSeconds: tba.t ?? 0,
        source: "tba",
        estimated: tba.t !== undefined,
      };
      continue;
    }
    const guess = estimates.get(m.key);
    if (guess) {
      plan[m.key] = {
        matchKey: m.key,
        videoId: guess.videoId,
        startSeconds: guess.startSeconds,
        source: "estimated",
        estimated: true,
      };
    }
  }
  return plan;
}

/**
 * Where to seek for a tap: the match start in the video, plus the tap's time
 * (tenths of a second since Start), minus a lead-in so you see the run-up.
 * Never before 0.
 */
export function seekTarget(video: Pick<MatchVideo, "startSeconds">, tenths: number, leadInSeconds: number): number {
  return Math.max(0, video.startSeconds + tenths / 10 - leadInSeconds);
}
