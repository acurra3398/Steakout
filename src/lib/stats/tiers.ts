import type { TeamStats } from "./team";

export type Tier = "a lot" | "some" | "a little";

/** The metric a team's scoring is judged on: `points`, else the first average metric. */
export function scoringMetric(teams: Map<number, TeamStats>): string | null {
  for (const s of teams.values()) if (s.consistency.metric) return s.consistency.metric;
  return null;
}

/**
 * "Scores a lot / some / a little": thirds of the event by average on `metric`, among teams
 * with at least `minMatches` scouted. Strategy rarely needs more precision than this. Empty
 * until at least three teams qualify.
 */
export function scoringTiers(teams: Map<number, TeamStats>, metric: string | null, minMatches = 1): Map<number, Tier> {
  const out = new Map<number, Tier>();
  if (!metric) return out;
  const rows: { team: number; mean: number }[] = [];
  for (const [team, s] of teams) {
    const m = s.metrics[metric];
    if (m?.summary === "average" && m.mean !== null && m.n >= minMatches) rows.push({ team, mean: m.mean });
  }
  if (rows.length < 3) return out;
  rows.sort((a, b) => a.mean - b.mean);
  const lo = rows[Math.floor(rows.length / 3)].mean;
  const hi = rows[Math.floor((rows.length * 2) / 3)].mean;
  if (hi === lo) return out;
  for (const r of rows) out.set(r.team, r.mean >= hi ? "a lot" : r.mean >= lo ? "some" : "a little");
  return out;
}
