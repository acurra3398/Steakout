import { played, sortMatches, teamNumber } from "@/lib/schedule";
import type { EventBundle, TbaMatch } from "@/lib/tba/types";

export type Color = "red" | "blue";

/** Where a team stands in a match: its color, partners and opponents. Null if it isn't in it. */
export function sides(match: TbaMatch, team: number): { color: Color; partners: number[]; opponents: number[] } | null {
  for (const color of ["red", "blue"] as const) {
    const ours = match.alliances[color].team_keys.map(teamNumber);
    if (ours.includes(team)) {
      const other = color === "red" ? "blue" : "red";
      return {
        color,
        partners: ours.filter((t) => t !== team),
        opponents: match.alliances[other].team_keys.map(teamNumber),
      };
    }
  }
  return null;
}

/** A team's upcoming matches in schedule order. */
export function upcomingFor(bundle: Pick<EventBundle, "matches">, team: number): TbaMatch[] {
  return sortMatches(bundle.matches).filter((m) => !played(m) && sides(m, team) != null);
}

export interface TeamResult {
  color: Color;
  /** Null until it's played. */
  result: "W" | "L" | "T" | null;
  ours: number;
  theirs: number;
}

/** How a played match went for one team. */
export function resultFor(match: TbaMatch, team: number): TeamResult | null {
  const s = sides(match, team);
  if (!s) return null;
  const other = s.color === "red" ? "blue" : "red";
  const ours = match.alliances[s.color].score;
  const theirs = match.alliances[other].score;
  // TBA scores are -1 until a match is played.
  if (ours < 0 || theirs < 0) return { color: s.color, result: null, ours, theirs };
  const result = match.winning_alliance === s.color ? "W" : match.winning_alliance === "" ? "T" : "L";
  return { color: s.color, result, ours, theirs };
}

/** "5-3-1" from a team's played matches. */
export function record(matches: TbaMatch[], team: number): { wins: number; losses: number; ties: number } {
  const r = { wins: 0, losses: 0, ties: 0 };
  for (const m of matches) {
    const res = resultFor(m, team)?.result;
    if (res === "W") r.wins++;
    else if (res === "L") r.losses++;
    else if (res === "T") r.ties++;
  }
  return r;
}

/** A YouTube link that starts at a second, for opening in the YouTube app or a new tab. */
export function youtubeUrl(videoId: string, startSeconds?: number): string {
  const t = startSeconds && startSeconds > 0 ? `&t=${Math.floor(startSeconds)}s` : "";
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}${t}`;
}

/** When a match is (or was) on, in the event's time zone: "Sat 2:15 PM". */
export function matchTime(match: TbaMatch, timeZone?: string | null): string | null {
  const s = match.actual_time ?? match.predicted_time ?? match.time;
  if (s == null) return null;
  try {
    return new Date(s * 1000).toLocaleString("en-US", {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
      ...(timeZone ? { timeZone } : {}),
    });
  } catch {
    return new Date(s * 1000).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
  }
}

/** "Mar 20–22" from TBA's dates. */
export function eventDates(start: string, end: string): string {
  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
  if (!start) return "";
  if (!end || start === end) return fmt(start, { month: "short", day: "numeric" });
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${fmt(start, { month: "short", day: "numeric" })}–${fmt(end, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}`;
}
