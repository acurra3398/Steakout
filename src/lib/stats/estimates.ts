import type { EstimateSource, GameConfig } from "@/game/types";
import type { TbaMatch } from "@/lib/tba/types";
import { buildContext, heldSeconds, missedMetric } from "./context";
import type { EffectiveReport } from "./corrections";

/** Per report: how much one tap is worth for each estimate (EstimateDef.id → amount per tap). */
export type EstimateRate = { rate: number; source: EstimateSource; officialZero?: boolean };
export type EstimateRates = Map<string, Record<string, EstimateRate>>;

/** Rates for one estimate across the event, so the team page can say where a number came from. */
export interface EstimateSummary {
  id: string;
  /** Amount per tap from fully scouted alliances, or the game's fallback when there are none. */
  eventRate: number;
  /** Alliances where all three robots were scouted and the official count was in. */
  calibratedFrom: number;
  conflicts: string[];
}

export type ScoreWindow = { end: number; fuel: number };

/** Consecutive windows from phase start. End times are elapsed match seconds.
 * Fuel is the increase during that interval, after adjusting for scoreboard delay. */
export function validWindows(value: unknown, start: number, end: number, official: number): value is ScoreWindow[] {
  if (!Array.isArray(value) || !value.length || value.length > 500) return false;
  let total = 0;
  for (const w of value) {
    if (!w || !Number.isFinite(w.end) || w.end <= start || w.end > end || !Number.isSafeInteger(w.fuel) || w.fuel < 0) return false;
    start = w.end;
    total += w.fuel;
  }
  return start === end && total === official;
}

/** Attribute a window by overlapping seconds. Average the observers of each
 * robot before allocating. Unexplained increases invalidate the finer split. */
function windowShares(robots: EffectiveReport[][], windows: ScoreWindow[], start: number) {
  const shares = new Map<string, number>();
  for (const w of windows) {
    const overlap = (r: EffectiveReport) =>
      r.taps.reduce(
        (sum, t) =>
          t.u || t.c !== "SV" ? sum : sum + Math.max(0, Math.min(w.end, t.t / 10 + heldSeconds(t.d)) - Math.max(start, t.t / 10)),
        0,
      );
    const total = robots.reduce((n, rs) => n + rs.reduce((sum, r) => sum + overlap(r), 0) / rs.length, 0);
    if (!total && w.fuel) return null;
    for (const r of robots.flat()) {
      shares.set(r.id, (shares.get(r.id) ?? 0) + (total ? (w.fuel * overlap(r)) / total : 0));
    }
    start = w.end;
  }
  return shares;
}

const COLORS = ["red", "blue"] as const;
const teamNumber = (key: string) => Number(key.replace(/^frc/, "").replace(/[A-Z]$/, ""));

/**
 * How much each volley-style tap is worth, per report. See EstimateDef for the rule. Pure.
 * Reports in matches TBA doesn't know about (or hasn't scored) use the event rate, uncapped.
 */
export function estimateRates(
  game: GameConfig,
  reports: EffectiveReport[],
  matches: TbaMatch[] = [],
): { rates: EstimateRates; summaries: EstimateSummary[] } {
  const rates: EstimateRates = new Map();
  const defs = game.estimates ?? [];
  if (!defs.length) return { rates, summaries: [] };

  const counted = reports.filter((r) => !r.discarded);
  const byMatchTeam = new Map<string, EffectiveReport[]>();
  for (const r of counted) {
    const k = `${r.matchKey}|${r.team}`;
    const list = byMatchTeam.get(k) ?? [];
    list.push(r);
    byMatchTeam.set(k, list);
  }
  const contexts = new Map(counted.map((r) => [r.id, buildContext(r, game)]));
  const summaries: EstimateSummary[] = [];
  for (const def of defs) {
    let officialSum = 0,
      tapSum = 0,
      calibratedFrom = 0;
    const conflicts: string[] = [];
    const seconds = (r: EffectiveReport) => contexts.get(r.id)!.count(def.counter, def.phases).value as number;
    const set = (r: EffectiveReport, rate: number, source: EstimateSource, official?: number) => {
      const row = rates.get(r.id) ?? {};
      row[def.id] = { rate, source, officialZero: official === 0 };
      rates.set(r.id, row);
    };
    const caps = new Map<string, { max: number; official: number }>();
    for (const match of matches) {
      for (const color of COLORS) {
        const bd = match.score_breakdown?.[color];
        const official = bd ? def.official(bd) : null;
        if (official == null || !Number.isFinite(official) || official < 0) continue;
        const keys = match.alliances[color]?.team_keys.slice(0, 3) ?? [];
        const groups = keys.map((k) => byMatchTeam.get(match.key + "|" + teamNumber(k)) ?? []);
        const robots = groups.map((rs) => rs.filter((r) => !r.noShow && !missedMetric(r, def.id)));
        const full = keys.length === 3 && groups.every((rs, i) => robots[i].length || (rs.length && rs.every((r) => r.noShow)));
        const observed = robots.filter((rs) => rs.length);
        const meanSum = (f: (r: EffectiveReport) => number) =>
          observed.reduce((n, rs) => n + rs.reduce((sum, r) => sum + f(r), 0) / rs.length, 0);
        const total = meanSum(seconds);
        const exact = meanSum((r) => contexts.get(r.id)!.count("fuel", def.phases).value as number);
        if (exact > official || (full && !total && exact !== official)) conflicts.push(match.key + " " + color);
        if (!total) continue;
        const max = Math.max(0, official - exact) / total;
        const all = observed.flat();
        if (!full) {
          for (const r of all) caps.set(r.id, { max, official });
          continue;
        }
        if (
          !exact &&
          groups.flat().every((r) => !missedMetric(r, def.id) && !r.flagged) &&
          groups.every((rs) => rs.every((r) => r.noShow) || rs.every((r) => !r.noShow))
        ) {
          officialSum += official;
          tapSum += total;
          calibratedFrom++;
        }
        let shares: Map<string, number> | null = null;
        let source: EstimateSource = "alliance";
        if (!exact && game.key === "rebuilt2026") {
          const auto = def.id === "autoFuel";
          const start = auto ? 0 : 23,
            end = auto ? 20 : game.matchLength;
          const field = def.id + "Windows";
          const replay = all
            .flatMap((r) => r.corrections)
            .filter((c) => c.kind === "field" && (c.value as { field?: string })?.field === field)
            .sort((a, b) => b.updatedAt - a.updatedAt || b.id.localeCompare(a.id))[0];
          const windows = (replay?.value as { value?: unknown })?.value;
          if (validWindows(windows, start, end, official)) {
            shares = windowShares(observed, windows, start);
            if (shares) source = "replay";
          }
          if (!shares && !auto) {
            const hub = bd?.hubScore as Record<string, number> | undefined;
            const shifts = game.phases.filter((p) => p.id !== "auto").map((p) => ({ end: p.end, fuel: hub?.[p.id + "Count"] }));
            if (validWindows(shifts, start, end, official)) {
              shares = windowShares(observed, shifts, start);
              if (shares) source = "shifts";
            }
          }
        }
        for (const r of all) set(r, shares && seconds(r) ? shares.get(r.id)! / seconds(r) : max, source, official);
      }
    }
    const eventRate = tapSum ? officialSum / tapSum : def.fallbackRate;
    for (const r of counted) {
      if (rates.get(r.id)?.[def.id]) continue;
      const cap = caps.get(r.id);
      set(r, Math.min(eventRate, cap?.max ?? Infinity), calibratedFrom ? "event" : "fallback", cap?.official);
    }
    summaries.push({ id: def.id, eventRate, calibratedFrom, conflicts });
  }
  return { rates, summaries };
}
