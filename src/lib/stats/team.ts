import type { GameConfig, MetricDef, MetricResult, TapRef } from "@/game/types";
import type { TbaMatch } from "@/lib/tba/types";
import { compareMatchKeys } from "@/lib/format";
import { buildContext, computeMetrics, tidyEvidence } from "./context";
import type { EffectiveReport, Flag } from "./corrections";
import type { EstimateRates } from "./estimates";
import type { Trust } from "./trust";
import { metricTrust } from "./trust";

type Value = number | boolean | null;

/** One scout's report on one robot in one match, with every metric computed. */
export interface ReportResult {
  reportId: string;
  scoutId: string;
  scoutName: string;
  noShow: boolean;
  flagged: Flag | null;
  report: EffectiveReport;
  results: Record<string, MetricResult>;
}

/** One scout's value for one metric in one match. */
export interface ScoutValue {
  reportId: string;
  scoutId: string;
  scoutName: string;
  value: Value;
  evidence: TapRef[];
  estimated?: boolean;
  sources?: MetricResult["sources"];
}

/** One metric for one robot in one match, with every scout combined. */
export interface MatchMetric {
  matchKey: string;
  /** Numbers: mean of the scouts. Booleans: yes if any scout saw it. `best` metrics: the highest. */
  value: Value;
  /** Every TapRef carries its reportId. For a yes, only the scouts who saw it. */
  evidence: TapRef[];
  byReport: ScoutValue[];
  /** Did the scouts agree? Null unless two or more scouts have a value. */
  agree: boolean | null;
  /** Part of the value came from the official score (volleys turned into fuel). */
  estimated?: boolean;
  sources?: MetricResult["sources"];
}

/** One robot in one match. */
export interface TeamMatch {
  matchKey: string;
  team: number;
  /** Counted (not discarded) reports, one per scout. */
  reports: ReportResult[];
  /** Every scout on it marked no-show. */
  noShow: boolean;
  flagged: boolean;
  metrics: Record<string, MatchMetric>;
}

export interface Agreement {
  agreed: number;
  /** Double-scouted matches where both scouts had a value. */
  compared: number;
}

interface SummaryBase {
  metric: string;
  label: string;
  unit?: string;
  higherIsBetter: boolean;
  headline: boolean;
  /** Matches with a value (no-shows don't count). */
  n: number;
  /** Per-match values, in match order. Only matches with a value. */
  matches: MatchMetric[];
  /** Null when the robot was never double-scouted on this metric. */
  agreement: Agreement | null;
}

export interface AverageSummary extends SummaryBase {
  summary: "average";
  mean: number | null;
  /** 75th percentile: a good day. */
  p75: number | null;
  /** Mean of the last 4 matches. */
  recent: number | null;
  /** Sample standard deviation. Null below 2 matches. */
  sd: number | null;
}

export interface RateSummary extends SummaryBase {
  summary: "rate";
  /** Matches where it happened. */
  yes: number;
  /** yes / n. Null when n is 0. */
  rate: number | null;
  yesMatches: MatchMetric[];
  noMatches: MatchMetric[];
  /** Every yes-match's evidence, in match order: tap "3 of 9" and these play. */
  evidence: TapRef[];
}

export interface BestSummary extends SummaryBase {
  summary: "best";
  best: number | null;
  /** The matches that reached `best`. */
  bestMatches: MatchMetric[];
  /** How many matches ended at each value, highest value first. */
  counts: { value: number; n: number; matchKeys: string[] }[];
}

export type MetricSummary = AverageSummary | RateSummary | BestSummary;

export type ConsistencyLabel = "Steady" | "Swingy" | "All over the place";

export interface Consistency {
  /** The metric it's measured on: `points`, else the first average metric. */
  metric: string | null;
  /** 1 − sd/mean, clamped 0–1. Null below 3 matches. */
  value: number | null;
  label: ConsistencyLabel | null;
}

export interface FlagMark extends Flag {
  matchKey: string;
  reportId: string;
}

export interface TeamStats {
  team: number;
  /** Every scouted match, in match order (including no-shows). */
  matches: TeamMatch[];
  /** Matches where at least one scout saw the robot play. */
  played: number;
  noShows: string[];
  /** Matches with two or more counted reports. */
  doubleScouted: number;
  metrics: Record<string, MetricSummary>;
  consistency: Consistency;
  flags: FlagMark[];
  /** Discarded reports on this team, to show greyed out. */
  discarded: EffectiveReport[];
  /** Per metric. eventStats fills in the TBA parts. */
  trust: Record<string, Trust>;
}

export interface TeamStatsOptions {
  /** TBA matches. When given, match order follows this list; others go after, by key. */
  matches?: TbaMatch[];
  /** Per report, what a volley-style tap is worth (estimateRates). */
  rates?: EstimateRates;
}

// ---------- small math ----------

const toNum = (v: Value): number | null => (v === null ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function sampleSd(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const m = mean(xs)!;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Percentile with linear interpolation between ranks (Excel PERCENTILE.INC). */
function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = p * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Two scouts' counts agree when within max(2, 20% of the larger). */
export function numbersAgree(values: number[]): boolean {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const big = Math.max(...values.map(Math.abs));
  return max - min <= Math.max(2, 0.2 * big);
}

// ---------- combining scouts ----------

function combine(matchKey: string, def: MetricDef, byReport: ScoutValue[]): MatchMetric {
  const present = byReport.filter((s) => s.value !== null);
  let value: Value = null;
  let evidence: TapRef[] = [];
  let agree: boolean | null = null;

  if (present.length > 0) {
    const allBool = present.every((s) => typeof s.value === "boolean");
    if (allBool) {
      const yes = present.filter((s) => s.value === true);
      value = yes.length > 0;
      evidence = (value ? yes : present).flatMap((s) => s.evidence);
      if (present.length > 1) agree = present.every((s) => s.value === present[0].value);
    } else {
      const nums = present.map((s) => toNum(s.value)!);
      if (def.summary === "best") {
        // A level: the highest any scout saw, with that scout's proof.
        const best = Math.max(...nums);
        value = best;
        evidence = present.filter((_, i) => nums[i] === best).flatMap((s) => s.evidence);
        if (nums.length > 1) agree = nums.every((n) => n === nums[0]);
      } else {
        value = mean(nums);
        evidence = present.flatMap((s) => s.evidence);
        if (nums.length > 1) agree = numbersAgree(nums);
      }
    }
  }
  const estimated = byReport.some((s) => s.estimated);
  return { matchKey, value, evidence: tidyEvidence(evidence), byReport, agree, ...(estimated ? { estimated, sources: [...new Set(present.flatMap(s => s.sources ?? []))] } : {}) };
}

// ---------- summaries ----------

function summarize(def: MetricDef, all: MatchMetric[]): MetricSummary {
  const matches = all.filter((m) => m.value !== null);
  const compared = matches.filter((m) => m.agree !== null);
  const base: SummaryBase = {
    metric: def.id,
    label: def.label,
    ...(def.unit !== undefined ? { unit: def.unit } : {}),
    higherIsBetter: def.higherIsBetter !== false,
    headline: def.headline === true,
    n: matches.length,
    matches,
    agreement: compared.length ? { agreed: compared.filter((m) => m.agree).length, compared: compared.length } : null,
  };

  if (def.summary === "rate") {
    const isYes = (m: MatchMetric) => (typeof m.value === "boolean" ? m.value : (m.value as number) > 0);
    const yesMatches = matches.filter(isYes);
    return {
      ...base,
      summary: "rate",
      yes: yesMatches.length,
      rate: matches.length ? yesMatches.length / matches.length : null,
      yesMatches,
      noMatches: matches.filter((m) => !isYes(m)),
      evidence: yesMatches.flatMap((m) => m.evidence),
    };
  }

  const nums = matches.map((m) => toNum(m.value)!);

  if (def.summary === "best") {
    const best = nums.length ? Math.max(...nums) : null;
    const byValue = new Map<number, string[]>();
    matches.forEach((m, i) => {
      const keys = byValue.get(nums[i]) ?? [];
      keys.push(m.matchKey);
      byValue.set(nums[i], keys);
    });
    return {
      ...base,
      summary: "best",
      best,
      bestMatches: matches.filter((_, i) => nums[i] === best),
      counts: [...byValue.entries()].sort((a, b) => b[0] - a[0]).map(([value, matchKeys]) => ({ value, n: matchKeys.length, matchKeys })),
    };
  }

  return {
    ...base,
    summary: "average",
    mean: mean(nums),
    p75: percentile(nums, 0.75),
    recent: mean(nums.slice(-4)),
    sd: sampleSd(nums),
  };
}

/** Steady at or above 0.75 (spread under a quarter of the mean), Swingy at or above 0.5. */
export function consistencyLabel(value: number | null): ConsistencyLabel | null {
  if (value === null) return null;
  if (value >= 0.75) return "Steady";
  if (value >= 0.5) return "Swingy";
  return "All over the place";
}

function consistency(game: GameConfig, metrics: Record<string, MetricSummary>): Consistency {
  const def =
    game.metrics.find((m) => m.id === "points" && m.summary === "average") ?? game.metrics.find((m) => m.summary === "average");
  if (!def) return { metric: null, value: null, label: null };
  const s = metrics[def.id] as AverageSummary;
  if (s.n < 3 || s.mean === null || s.sd === null) return { metric: def.id, value: null, label: null };
  let value: number;
  if (s.mean <= 0) value = s.sd === 0 ? 1 : 0;
  else value = Math.min(1, Math.max(0, 1 - s.sd / s.mean));
  return { metric: def.id, value, label: consistencyLabel(value) };
}

// ---------- match order ----------

export function matchOrder(tbaMatches?: TbaMatch[]): (a: string, b: string) => number {
  if (!tbaMatches || tbaMatches.length === 0) return compareMatchKeys;
  const pos = new Map(tbaMatches.map((m, i) => [m.key, i]));
  return (a, b) => {
    const pa = pos.get(a);
    const pb = pos.get(b);
    if (pa !== undefined && pb !== undefined) return pa - pb;
    if (pa !== undefined) return -1;
    if (pb !== undefined) return 1;
    return compareMatchKeys(a, b);
  };
}

// ---------- main ----------

/**
 * Per-team stats from effective reports (see applyCorrections). Discarded
 * reports are skipped from the numbers and listed in `discarded`.
 *
 * Reports are grouped by (team, match): two scouts on one robot make one match.
 */
export function teamStats(game: GameConfig, reports: EffectiveReport[], opts: TeamStatsOptions = {}): Map<number, TeamStats> {
  const order = matchOrder(opts.matches);
  const groups = new Map<number, Map<string, ReportResult[]>>();
  const discarded = new Map<number, EffectiveReport[]>();

  for (const r of reports) {
    if (r.discarded) {
      const list = discarded.get(r.team) ?? [];
      list.push(r);
      discarded.set(r.team, list);
      continue;
    }
    const results = computeMetrics(r, game, buildContext(r, game, opts.rates?.get(r.id)));
    let byMatch = groups.get(r.team);
    if (!byMatch) groups.set(r.team, (byMatch = new Map()));
    const list = byMatch.get(r.matchKey) ?? [];
    list.push({ reportId: r.id, scoutId: r.scoutId, scoutName: r.scoutName, noShow: r.noShow, flagged: r.flagged, report: r, results });
    byMatch.set(r.matchKey, list);
  }

  const out = new Map<number, TeamStats>();
  const teams = new Set([...groups.keys(), ...discarded.keys()]);
  for (const team of [...teams].sort((a, b) => a - b)) {
    const byMatch = groups.get(team) ?? new Map<string, ReportResult[]>();
    const keys = [...byMatch.keys()].sort(order);
    const matches: TeamMatch[] = keys.map((matchKey) => {
      const rs = byMatch.get(matchKey)!.sort((a, b) => a.report.createdAt - b.report.createdAt || (a.reportId < b.reportId ? -1 : 1));
      const metrics: Record<string, MatchMetric> = {};
      for (const def of game.metrics) {
        const byReport: ScoutValue[] = rs.map((r) => ({
          reportId: r.reportId,
          scoutId: r.scoutId,
          scoutName: r.scoutName,
          value: r.results[def.id].value,
          evidence: r.results[def.id].evidence,
          ...(r.results[def.id].estimated ? { estimated: true, sources: r.results[def.id].sources } : {}),
        }));
        metrics[def.id] = combine(matchKey, def, byReport);
      }
      return {
        matchKey,
        team,
        reports: rs,
        noShow: rs.every((r) => r.noShow),
        flagged: rs.some((r) => r.flagged !== null),
        metrics,
      };
    });

    const metrics: Record<string, MetricSummary> = {};
    for (const def of game.metrics) metrics[def.id] = summarize(def, matches.map((m) => m.metrics[def.id]));

    const stats: TeamStats = {
      team,
      matches,
      played: matches.filter((m) => !m.noShow).length,
      noShows: matches.filter((m) => m.noShow).map((m) => m.matchKey),
      doubleScouted: matches.filter((m) => m.reports.length > 1).length,
      metrics,
      consistency: consistency(game, metrics),
      flags: matches.flatMap((m) =>
        m.reports.filter((r) => r.flagged).map((r) => ({ matchKey: m.matchKey, reportId: r.reportId, ...r.flagged! })),
      ),
      discarded: discarded.get(team) ?? [],
      trust: {},
    };
    stats.trust = metricTrust(stats, game);
    out.set(team, stats);
  }
  return out;
}
