import type { GameConfig } from "@/game/types";
import type { TeamStats, Trust } from "@/lib/stats";
import type { EventBundle } from "@/lib/tba/types";
import { formatNumber, formatPrimary, primaryValue } from "./metric-view";

/** One row of the team list: everything it sorts, searches and shows. */
export interface TeamRow {
  team: number;
  name: string;
  rank: number | null;
  epa: number | null;
  opr: number | null;
  stats: TeamStats | undefined;
}

export type SortKey = "rank" | "epa" | "opr" | "team" | `m:${string}`;

export interface SortOption {
  key: SortKey;
  label: string;
  /** Best first means descending, except rank and team number. */
  ascending: boolean;
}

/** Rank, EPA, OPR, each headline metric, then team number. */
export function sortOptions(game: GameConfig): SortOption[] {
  return [
    { key: "rank", label: "Rank", ascending: true },
    { key: "epa", label: "EPA", ascending: false },
    { key: "opr", label: "OPR", ascending: false },
    ...game.metrics
      .filter((m) => m.headline)
      .map((m): SortOption => ({ key: `m:${m.id}`, label: m.label, ascending: m.higherIsBetter === false })),
    { key: "team", label: "Number", ascending: true },
  ];
}

export function teamRows(bundle: EventBundle, teams: Map<number, TeamStats>): TeamRow[] {
  const rank = new Map(bundle.rankings.map((r) => [r.team_key, r.rank]));
  return bundle.teams.map((t) => ({
    team: t.team_number,
    name: t.nickname,
    rank: rank.get(t.key) ?? null,
    epa: bundle.epa[t.team_number]?.total ?? null,
    opr: bundle.oprs?.oprs[t.key] ?? null,
    stats: teams.get(t.team_number),
  }));
}

export function sortValue(row: TeamRow, key: SortKey): number | null {
  switch (key) {
    case "rank":
      return row.rank;
    case "epa":
      return row.epa;
    case "opr":
      return row.opr;
    case "team":
      return row.team;
    default:
      return primaryValue(row.stats?.metrics[key.slice(2)]);
  }
}

/** The sorted value as text: "3", "54.1", "4 of 7". */
export function sortText(row: TeamRow, key: SortKey): string {
  if (key.startsWith("m:")) return formatPrimary(row.stats?.metrics[key.slice(2)]);
  const v = sortValue(row, key);
  return v === null ? "–" : key === "rank" || key === "team" ? String(v) : formatNumber(v);
}

/** Trust behind the sorted value, for metric sorts. */
export function sortTrust(row: TeamRow, key: SortKey): Trust | null {
  if (!key.startsWith("m:") || !row.stats?.metrics[key.slice(2)]?.n) return null;
  return row.stats.trust[key.slice(2)] ?? null;
}

/** Best first by the option's direction (flipped when `reverse`); teams with no value always go last. */
export function sortRows(rows: TeamRow[], option: SortOption, reverse = false): TeamRow[] {
  const dir = (option.ascending ? 1 : -1) * (reverse ? -1 : 1);
  return [...rows].sort((a, b) => {
    const va = sortValue(a, option.key);
    const vb = sortValue(b, option.key);
    if (va === null && vb === null) return a.team - b.team;
    if (va === null) return 1;
    if (vb === null) return -1;
    return (va - vb) * dir || a.team - b.team;
  });
}

/** Digits match the start of the number; anything else matches the nickname. */
export function searchRows(rows: TeamRow[], query: string): TeamRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => String(r.team).startsWith(q) || r.name.toLowerCase().includes(q));
}
