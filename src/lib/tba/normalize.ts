import type { TbaAlliance, TbaEvent, TbaMatch, TbaOprs, TbaRanking, TbaTeam, TbaVideo, TeamEpa } from "./types";

/**
 * Turn raw TBA v3 and Statbotics v3 JSON into the shapes in ./types.
 *
 * We copy only the fields the app uses. That keeps what phones download small
 * and means an extra field TBA adds later can't leak into storage. Every
 * reader is defensive: a missing or null field becomes a sensible default
 * instead of a crash, since TBA's data is entered by volunteers at events.
 */

type Raw = Record<string, unknown>;

const obj = (v: unknown): Raw => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const optStr = (v: unknown): string | null => (typeof v === "string" ? v : null);
const optNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const num = (v: unknown, fallback: number): number => optNum(v) ?? fallback;
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === "string");
const numRecord = (v: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(obj(v)).filter((e): e is [string, number] => optNum(e[1]) !== null));

/** TBA event keys: a 4-digit year then a lowercase code, like 2026mdbob. */
const EVENT_KEY = /^\d{4}[a-z0-9]{1,20}$/;

/** A clean event key from a query string, or null. */
export function parseEventKey(input: string | null | undefined): string | null {
  const key = input?.trim().toLowerCase() ?? "";
  return EVENT_KEY.test(key) ? key : null;
}

/** 2026 from "2026mdbob". */
export const eventYear = (key: string): number => Number(key.slice(0, 4));

/** A season year from a query string, or null. TBA has data from 1992. */
export function parseYear(input: string | null | undefined, now = new Date()): number | null {
  const s = input?.trim() ?? "";
  if (!/^\d{4}$/.test(s)) return null;
  const year = Number(s);
  return year >= 1992 && year <= now.getFullYear() + 1 ? year : null;
}

/** 686 from "frc686". Null for anything else (including offseason "frc686B"). */
export function teamFromKey(key: string): number | null {
  const m = /^frc(\d+)$/.exec(key);
  return m ? Number(m[1]) : null;
}

/** From TBA's Event or Event_Simple. Event_Simple has no short_name, timezone or webcasts. */
export function toEvent(raw: unknown): TbaEvent {
  const r = obj(raw);
  const key = str(r.key);
  const event: TbaEvent = {
    key,
    name: str(r.name),
    short_name: optStr(r.short_name),
    event_code: str(r.event_code),
    event_type: num(r.event_type, -1),
    start_date: str(r.start_date),
    end_date: str(r.end_date),
    year: num(r.year, eventYear(key)),
    city: optStr(r.city),
    state_prov: optStr(r.state_prov),
    timezone: optStr(r.timezone),
  };
  if (Array.isArray(r.webcasts)) {
    event.webcasts = r.webcasts
      .map(obj)
      .filter((w) => typeof w.channel === "string" && typeof w.type === "string")
      .map((w) => ({ type: str(w.type), channel: str(w.channel), date: optStr(w.date), file: optStr(w.file) }));
  }
  return event;
}

/** A light row for the event picker. */
export interface EventListItem {
  key: string;
  name: string;
  start_date: string;
  end_date: string;
  city: string | null;
  state_prov: string | null;
  /** TBA EventType: 0 regional, 1 district, 2 district champs, 3 champs division, 4 champs finals, 99 offseason, 100 preseason. */
  event_type: number;
}

export function toEventListItem(raw: unknown): EventListItem {
  const e = toEvent(raw);
  return {
    key: e.key,
    name: e.name,
    start_date: e.start_date,
    end_date: e.end_date,
    city: e.city ?? null,
    state_prov: e.state_prov ?? null,
    event_type: e.event_type,
  };
}

/** Events by start date, then name. */
export function sortEvents<T extends { start_date: string; name: string; key: string }>(events: T[]): T[] {
  return [...events].sort(
    (a, b) =>
      a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key),
  );
}

/** From TBA's Team (or Team_Simple, which has no rookie_year). */
export function toTeam(raw: unknown): TbaTeam {
  const r = obj(raw);
  const key = str(r.key);
  return {
    key,
    team_number: num(r.team_number, teamFromKey(key) ?? 0),
    nickname: str(r.nickname),
    name: str(r.name),
    city: optStr(r.city),
    state_prov: optStr(r.state_prov),
    rookie_year: optNum(r.rookie_year),
  };
}

function toAlliance(raw: unknown): TbaAlliance {
  const r = obj(raw);
  return {
    // TBA uses -1 for "not played"; treat a missing score the same way.
    score: num(r.score, -1),
    team_keys: strs(r.team_keys),
    surrogate_team_keys: strs(r.surrogate_team_keys),
    dq_team_keys: strs(r.dq_team_keys),
  };
}

const LEVELS = new Set<TbaMatch["comp_level"]>(["qm", "ef", "qf", "sf", "f"]);
const LEVEL_ORDER: Record<TbaMatch["comp_level"], number> = { qm: 0, ef: 1, qf: 2, sf: 3, f: 4 };

/**
 * From TBA's Match. Null for matches the app doesn't track: practice matches
 * ("pm", which TBA lists separately anyway) or rows without a key.
 */
export function toMatch(raw: unknown): TbaMatch | null {
  const r = obj(raw);
  const key = str(r.key);
  const level = r.comp_level as TbaMatch["comp_level"];
  if (!key || !LEVELS.has(level)) return null;
  const alliances = obj(r.alliances);
  const sb = obj(r.score_breakdown);
  const hasBreakdown = r.score_breakdown != null && Object.keys(obj(sb.red)).length + Object.keys(obj(sb.blue)).length > 0;
  return {
    key,
    comp_level: level,
    set_number: num(r.set_number, 1),
    match_number: num(r.match_number, 1),
    event_key: str(r.event_key) || key.split("_")[0],
    alliances: { red: toAlliance(alliances.red), blue: toAlliance(alliances.blue) },
    winning_alliance: r.winning_alliance === "red" || r.winning_alliance === "blue" ? r.winning_alliance : "",
    time: optNum(r.time),
    predicted_time: optNum(r.predicted_time),
    actual_time: optNum(r.actual_time),
    post_result_time: optNum(r.post_result_time),
    score_breakdown: hasBreakdown ? { red: obj(sb.red), blue: obj(sb.blue) } : null,
    videos: arr(r.videos)
      .map(obj)
      .filter((v) => typeof v.type === "string" && typeof v.key === "string" && v.key !== "")
      .map((v): TbaVideo => ({ type: str(v.type), key: str(v.key) })),
  };
}

/** Matches from a TBA list: the ones we track, normalized. */
export function toMatches(raw: unknown): TbaMatch[] {
  return arr(raw)
    .map(toMatch)
    .filter((m): m is TbaMatch => m !== null);
}

/** Event schedule order: quals, then playoffs; by set, then match number. */
export function compareSchedule(a: TbaMatch, b: TbaMatch): number {
  return (
    LEVEL_ORDER[a.comp_level] - LEVEL_ORDER[b.comp_level] ||
    a.set_number - b.set_number ||
    a.match_number - b.match_number ||
    (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  );
}

/** A season match without its score breakdown, which is most of a match's size. */
export function slimMatch(m: TbaMatch): TbaMatch {
  return { ...m, score_breakdown: null };
}

/** From TBA's Event_OPRs. Null when TBA has none yet (null, or all three empty). */
export function toOprs(raw: unknown): TbaOprs | null {
  if (raw === null || typeof raw !== "object") return null;
  const r = obj(raw);
  const oprs: TbaOprs = { oprs: numRecord(r.oprs), dprs: numRecord(r.dprs), ccwms: numRecord(r.ccwms) };
  const empty = !Object.keys(oprs.oprs).length && !Object.keys(oprs.dprs).length && !Object.keys(oprs.ccwms).length;
  return empty ? null : oprs;
}

/** From TBA's Event_Ranking (an object holding `rankings`), or [] when TBA has none yet. */
export function toRankings(raw: unknown): TbaRanking[] {
  return arr(obj(raw).rankings)
    .map(obj)
    .filter((r) => typeof r.team_key === "string" && optNum(r.rank) !== null)
    .map((r): TbaRanking => {
      const rec = r.record == null ? null : obj(r.record);
      return {
        rank: num(r.rank, 0),
        team_key: str(r.team_key),
        record: rec ? { wins: num(rec.wins, 0), losses: num(rec.losses, 0), ties: num(rec.ties, 0) } : null,
        matches_played: num(r.matches_played, 0),
        sort_orders: arr(r.sort_orders).filter((x): x is number => optNum(x) !== null),
      };
    })
    .sort((a, b) => a.rank - b.rank);
}

/** A Statbotics number: plain in current v3, {mean, sd} in older v3 responses. */
function sbNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v !== null && typeof v === "object") return sbNum((v as Raw).mean);
  return null;
}

/**
 * EPAs from Statbotics `GET /v3/team_events?event=...`: a list of TeamEvent
 * objects. Per Statbotics' source (backend/src/db/models/team_event.py), each
 * has `team` (number) and `epa.breakdown.{total,auto,teleop,endgame}_points`
 * (numbers). Older responses had `epa.total_points: {mean, sd}`; both work.
 * Rows without a team or a total are skipped.
 */
export function epaFromStatbotics(raw: unknown): Record<number, TeamEpa> {
  const out: Record<number, TeamEpa> = {};
  for (const row of arr(raw).map(obj)) {
    const team = typeof row.team === "number" ? row.team : Number(row.team);
    if (!Number.isInteger(team) || team <= 0) continue;
    const epa = obj(row.epa);
    const bd = obj(epa.breakdown);
    const total = sbNum(bd.total_points) ?? sbNum(epa.total_points);
    if (total === null) continue;
    out[team] = {
      team,
      total,
      auto: sbNum(bd.auto_points),
      teleop: sbNum(bd.teleop_points),
      endgame: sbNum(bd.endgame_points),
      source: "statbotics",
    };
  }
  return out;
}
