import type { Station } from "@/game/types";
import type { EventBundle, TbaMatch } from "./tba/types";

const LEVEL_ORDER: Record<string, number> = { qm: 0, ef: 1, qf: 2, sf: 3, f: 4 };

/** Matches in the order they're played. */
export function sortMatches(matches: TbaMatch[]): TbaMatch[] {
  return [...matches].sort(
    (a, b) =>
      (LEVEL_ORDER[a.comp_level] ?? 9) - (LEVEL_ORDER[b.comp_level] ?? 9) ||
      a.set_number - b.set_number ||
      a.match_number - b.match_number,
  );
}

export const teamNumber = (teamKey: string) => Number(teamKey.replace(/^frc/, ""));

/** The team at a driver station, or null if the schedule doesn't say. */
export function teamAt(match: TbaMatch, station: Station): number | null {
  const color = station.startsWith("red") ? "red" : "blue";
  const i = Number(station.at(-1)) - 1;
  const key = match.alliances[color].team_keys[i];
  return key ? teamNumber(key) : null;
}

/** Where a team stands in a match. */
export function stationOf(match: TbaMatch, team: number): Station | null {
  for (const color of ["red", "blue"] as const) {
    const i = match.alliances[color].team_keys.indexOf(`frc${team}`);
    if (i >= 0) return `${color}${i + 1}` as Station;
  }
  return null;
}

export const played = (m: TbaMatch) => m.alliances.red.score >= 0 && m.alliances.blue.score >= 0 && m.actual_time != null;

export function teamName(bundle: EventBundle | null | undefined, team: number): string {
  return bundle?.teams.find((t) => t.team_number === team)?.nickname ?? "";
}

export function stationLabel(s: Station): string {
  return `${s.startsWith("red") ? "Red" : "Blue"} ${s.at(-1)}`;
}

/** The next match that hasn't been played, optionally only ones with this team. */
export function nextMatch(bundle: EventBundle, team?: number): TbaMatch | null {
  return (
    sortMatches(bundle.matches).find(
      (m) => !played(m) && (team == null || stationOf(m, team) != null),
    ) ?? null
  );
}
