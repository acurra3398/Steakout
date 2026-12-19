import type { GameConfig } from "@/game/types";
import type { TbaMatch } from "@/lib/tba/types";
import { buildContext } from "./context";
import type { EffectiveReport } from "./corrections";

/** Per report: how much one tap is worth for each estimate (EstimateDef.id → amount per tap). */
export type EstimateRates = Map<string, Record<string, number>>;

/** Rates for one estimate across the event, so the team page can say where a number came from. */
export interface EstimateSummary {
  id: string;
  /** Amount per tap from fully scouted alliances, or the game's fallback when there are none. */
  eventRate: number;
  /** Alliances where all three robots were scouted and the official count was in. */
  calibratedFrom: number;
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
  const set = (reportId: string, id: string, rate: number) => {
    const row = rates.get(reportId) ?? {};
    row[id] = rate;
    rates.set(reportId, row);
  };

  const summaries: EstimateSummary[] = [];
  for (const def of defs) {
    const taps = (r: EffectiveReport) => (r.noShow ? 0 : (contexts.get(r.id)!.count(def.counter, def.phases).value as number));
    // Average over the scouts on one robot, so double coverage doesn't count twice.
    const robotTaps = (rs: EffectiveReport[]) => rs.reduce((a, r) => a + taps(r), 0) / rs.length;

    let officialSum = 0;
    let tapSum = 0;
    let calibratedFrom = 0;
    const partial: { reports: EffectiveReport[]; official: number | null }[] = [];
    const done = new Set<string>();

    for (const match of matches) {
      for (const color of COLORS) {
        const keys = match.alliances[color]?.team_keys.slice(0, 3) ?? [];
        const robots = keys.map((k) => byMatchTeam.get(`${match.key}|${teamNumber(k)}`) ?? []);
        const scouted = robots.filter((rs) => rs.length > 0);
        if (!scouted.length) continue;
        const bd = match.score_breakdown?.[color];
        const raw = bd ? def.official(bd) : null;
        const official = typeof raw === "number" && Number.isFinite(raw) ? raw : null;
        const all = scouted.flat();
        all.forEach((r) => done.add(r.id));

        const total = robots.reduce((a, rs) => a + (rs.length ? robotTaps(rs) : 0), 0);
        if (official !== null && keys.length === 3 && scouted.length === 3 && total > 0) {
          // Everyone on the alliance was watched: split the official count by share of taps.
          for (const r of all) set(r.id, def.id, official / total);
          officialSum += official;
          tapSum += total;
          calibratedFrom++;
        } else {
          partial.push({ reports: all, official });
        }
      }
    }

    const eventRate = tapSum > 0 ? officialSum / tapSum : def.fallbackPerTap;
    for (const { reports: rs, official } of partial) {
      for (const r of rs) {
        const n = taps(r);
        // Never more than the whole alliance officially scored.
        const rate = official !== null && n > 0 ? Math.min(eventRate, official / n) : eventRate;
        set(r.id, def.id, rate);
      }
    }
    for (const r of counted) if (!done.has(r.id)) set(r.id, def.id, eventRate);
    summaries.push({ id: def.id, eventRate, calibratedFrom });
  }
  return { rates, summaries };
}
