import { STATIONS, type Station } from "@/game/types";
import { stationOf, teamAt } from "@/lib/schedule";
import type { TbaMatch } from "@/lib/tba/types";

/**
 * Coverage: for every played match and station, did we get a report? Pure.
 *
 * A report lands on the station its (corrected) team stood at in TBA's
 * schedule, or the station the scout picked when the team isn't in the match.
 * Discarded reports don't count as coverage, but they do show the scout turned
 * one in.
 */

export type CellState = "reported" | "doubled" | "missing" | "no-show";

/** The report fields coverage needs. EffectiveReport fits. */
export interface CoverageReport {
  id: string;
  matchKey: string;
  team: number;
  station: Station;
  scoutId: string;
  scoutName: string;
  noShow: boolean;
  discarded: boolean;
}

export interface CoverageAssignment {
  matchKey: string;
  station: Station;
  scoutId: string;
  deletedAt?: number | null;
}

export interface CoverageCell {
  matchKey: string;
  station: Station;
  team: number | null;
  state: CellState;
  /** Counted reports on this robot. */
  reports: CoverageReport[];
  /** Thrown-out reports on this robot. */
  discarded: CoverageReport[];
  /** Scouts assigned to this robot. */
  assigned: string[];
  /** Assigned scouts who turned in nothing for this match. */
  missedBy: string[];
}

export interface CoverageRow {
  matchKey: string;
  cells: CoverageCell[];
}

export interface Coverage {
  rows: CoverageRow[];
  totals: { robots: number; covered: number; missing: number; doubled: number; noShow: number };
  /** Scout id → matches they were assigned and turned in nothing, in play order. */
  missed: Map<string, string[]>;
}

export function coverage(
  matches: TbaMatch[],
  reports: CoverageReport[],
  assignments: CoverageAssignment[],
): Coverage {
  const byMatch = new Map<string, CoverageReport[]>();
  for (const r of reports) byMatch.set(r.matchKey, [...(byMatch.get(r.matchKey) ?? []), r]);
  const assignedTo = new Map<string, string[]>();
  for (const a of assignments) {
    if (a.deletedAt) continue;
    const k = `${a.matchKey}|${a.station}`;
    const list = assignedTo.get(k) ?? [];
    if (!list.includes(a.scoutId)) list.push(a.scoutId);
    assignedTo.set(k, list);
  }

  const totals = { robots: 0, covered: 0, missing: 0, doubled: 0, noShow: 0 };
  const missed = new Map<string, string[]>();
  const rows: CoverageRow[] = matches.map((match) => {
    const here = byMatch.get(match.key) ?? [];
    const reportedBy = new Set(here.map((r) => r.scoutId));
    const at = new Map<Station, CoverageReport[]>();
    for (const r of here) {
      const s = stationOf(match, r.team) ?? r.station;
      at.set(s, [...(at.get(s) ?? []), r]);
    }
    const cells = STATIONS.map((station): CoverageCell => {
      const all = at.get(station) ?? [];
      const counted = all.filter((r) => !r.discarded);
      const assigned = assignedTo.get(`${match.key}|${station}`) ?? [];
      const missedBy = assigned.filter((id) => !reportedBy.has(id));
      for (const id of missedBy) missed.set(id, [...(missed.get(id) ?? []), match.key]);
      const state: CellState = !counted.length
        ? "missing"
        : counted.every((r) => r.noShow)
          ? "no-show"
          : counted.length > 1
            ? "doubled"
            : "reported";
      totals.robots++;
      if (state === "missing") totals.missing++;
      else totals.covered++;
      if (state === "doubled") totals.doubled++;
      if (state === "no-show") totals.noShow++;
      return { matchKey: match.key, station, team: teamAt(match, station), state, reports: counted, discarded: all.filter((r) => r.discarded), assigned, missedBy };
    });
    return { matchKey: match.key, cells };
  });
  return { rows, totals, missed };
}
