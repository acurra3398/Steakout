import { actionLabel, type MomentInput, type PlayItem } from "@/components/receipts/moments";
import type { FormField, GameConfig, MetricDef, Station, TapRef } from "@/game/types";
import { pct } from "@/lib/format";
import { played, sortMatches, stationOf } from "@/lib/schedule";
import type { AverageSummary, ClaimCheck, MatchMetric, MetricSummary, TeamMatch, TeamStats, Trust } from "@/lib/stats";
import type { EventBundle, TbaMatch } from "@/lib/tba/types";

/**
 * Pure helpers that turn the stats engine's output into what the team pages
 * show: the figure, the words under it, and the clips behind it. Everything
 * game-specific comes from the game config.
 */

type Value = number | boolean | null;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** `?n=254` → 254. Null for anything that isn't a team number. */
export function parseTeam(raw: string | null | undefined): number | null {
  const s = raw?.trim();
  if (!s || !/^\d{1,5}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

/** `?t=254,1678` → [254, 1678]: valid team numbers, no repeats, at most `max`. */
export function parseTeams(raw: string | null | undefined, max = 3): number[] {
  const out: number[] = [];
  for (const part of (raw ?? "").split(",")) {
    const n = parseTeam(part);
    if (n !== null && !out.includes(n)) out.push(n);
  }
  return out.slice(0, max);
}

/** 4.25 → "4.3", 4 → "4". */
export function formatNumber(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "–";
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** One match's value: a number, or Yes/No. */
export function formatValue(value: Value | undefined): string {
  if (value == null) return "–";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return formatNumber(value);
}

/** The one number a metric sorts and compares by. Null with no matches. */
export function primaryValue(s: MetricSummary | undefined): number | null {
  if (!s || s.n === 0) return null;
  if (s.summary === "average") return s.mean;
  if (s.summary === "rate") return s.rate;
  return s.best;
}

/** The figure for a metric: "4.3", "4 of 7", "3". */
export function formatPrimary(s: MetricSummary | undefined): string {
  if (!s || s.n === 0) return "–";
  if (s.summary === "rate") return `${s.yes} of ${s.n}`;
  return formatNumber(primaryValue(s));
}

/**
 * Which values are the better ones: the highest (or lowest), when at least two
 * values differ. Ties for best are all marked.
 */
export function betterMarks(values: (number | null)[], higherIsBetter: boolean, decimals?: number): boolean[] {
  // Compare what the reader sees: 23.84 and 23.76 both show as 23.8, so neither is better.
  const f = decimals === undefined ? 0 : 10 ** decimals;
  values = f ? values.map((v) => (v == null ? v : Math.round(v * f) / f)) : values;
  const present = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (present.length < 2 || present.every((v) => v === present[0])) return values.map(() => false);
  const best = higherIsBetter ? Math.max(...present) : Math.min(...present);
  return values.map((v) => v === best);
}

/* ---------------------------------------------------------------- moments */

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

/**
 * Where each metric usually happens in a match (tenths), from the first tap of
 * every match that has one, across all teams. A match where nothing was tapped
 * plays from here, so a missed climb opens near the end game, not at auto.
 */
export function typicalTimes(teams: Iterable<TeamStats>, game: GameConfig): Record<string, number> {
  const firsts: Record<string, number[]> = {};
  for (const s of teams) {
    for (const m of s.matches) {
      for (const def of game.metrics) {
        const ev = m.metrics[def.id]?.evidence;
        if (ev?.length) (firsts[def.id] ??= []).push(ev[0].t);
      }
    }
  }
  const out: Record<string, number> = {};
  for (const def of game.metrics) out[def.id] = median(firsts[def.id] ?? []) ?? 0;
  return out;
}

/** The parts of a report the labels need. */
export type TapSource = Map<string, { taps: { c: string }[] }>;

export interface ViewContext {
  game: GameConfig;
  team: number;
  reports: TapSource;
  typical: Record<string, number>;
}

/** The label of the tap behind a piece of evidence: "Climb failed". */
export function tapLabel(ctx: Pick<ViewContext, "game" | "reports">, ref: TapRef | undefined): string | null {
  if (!ref) return null;
  return actionLabel(ctx.game, ctx.reports.get(ref.reportId)?.taps[ref.tap]?.c);
}

/** A match's evidence, or one bare moment where it usually happens when nothing was tapped. */
export function evidenceOrMoment(evidence: TapRef[], matchKey: string, team: number, t: number): PlayItem[] {
  if (evidence.length) return evidence;
  const m: MomentInput = { matchKey, team, t, label: "Nothing tapped" };
  return [m];
}

/* ---------------------------------------------------------------- chips */

export interface ChipView {
  key: string;
  matchKey: string;
  /** Tenths of a second, shown on the chip. */
  t: number;
  note?: string;
  /** Where this chip starts in its group's `items`. */
  start: number;
  /** Nothing was tapped: plays where it usually happens. */
  muted: boolean;
}

export interface ChipGroup {
  title: string;
  /** Everything the chips play, in order; previous and next walk this. */
  items: PlayItem[];
  chips: ChipView[];
}

function chipGroup(
  title: string,
  matches: { matchKey: string; evidence: TapRef[] }[],
  ctx: ViewContext,
  metric: string,
  note: (m: { matchKey: string; evidence: TapRef[] }) => string | undefined,
): ChipGroup {
  const items: PlayItem[] = [];
  const chips: ChipView[] = [];
  for (const m of matches) {
    const start = items.length;
    const its = evidenceOrMoment(m.evidence, m.matchKey, ctx.team, ctx.typical[metric] ?? 0);
    items.push(...its);
    chips.push({ key: m.matchKey, matchKey: m.matchKey, t: its[0].t, note: note(m), start, muted: m.evidence.length === 0 });
  }
  return { title, items, chips };
}

/* ---------------------------------------------------------------- metric cards */

export interface MetricView {
  def: MetricDef;
  summary: MetricSummary;
  /** "4.3", "4 of 7", "3", or "–". */
  value: string;
  /** Under the figure: "in 7 matches", "57%". */
  sub: string;
  /** A second line of context, or null. */
  detail: string | null;
  trust: Trust | null;
  /** Tapping the figure plays these. */
  proof: PlayItem[];
  /** The chips under the figure. Null when there's nothing scouted. */
  group: ChipGroup | null;
}

export function metricView(def: MetricDef, s: MetricSummary, trust: Trust | null, ctx: ViewContext): MetricView {
  const base = { def, summary: s, trust };
  if (s.n === 0) return { ...base, value: "–", sub: "Not scouted yet", detail: null, proof: [], group: null };

  if (s.summary === "rate") {
    const bad = s.higherIsBetter ? s.noMatches : s.yesMatches;
    const k = bad.length;
    const title = s.higherIsBetter
      ? k === 0
        ? "No misses"
        : k === 1
          ? "The miss"
          : `The ${k} misses`
      : k === 0
        ? "Never seen"
        : `Seen in ${plural(k, "match", "matches")}`;
    const group = chipGroup(title, bad, ctx, def.id, (m) => tapLabel(ctx, m.evidence[0]) ?? "Nothing tapped");
    return {
      ...base,
      value: `${s.yes} of ${s.n}`,
      sub: `${pct(s.rate)} of matches`,
      detail: null,
      proof: s.higherIsBetter ? s.evidence : group.items,
      group,
    };
  }

  const group = chipGroup("Match by match", s.matches, ctx, def.id, (m) => formatValue((m as MatchMetric).value));
  if (s.summary === "best") {
    return {
      ...base,
      value: formatNumber(s.best),
      sub: `best, in ${plural(s.n, "match", "matches")}`,
      detail: `Reached ${formatNumber(s.best)} in ${s.bestMatches.length} of ${s.n}`,
      proof: group.items,
      group,
    };
  }

  const detail: string[] = [];
  const sources = [...new Set(s.matches.flatMap(m => m.sources ?? []))];
  if (sources.length) detail.push("Estimated from " + sources.map(v => ({
    fallback: "uncalibrated rate", event: "event rate", alliance: "alliance total", shifts: "shift totals", replay: "replay windows",
  })[v]).join(", "));
  if (s.p75 !== null && s.n >= 3) detail.push(`Good day ${formatNumber(s.p75)}`);
  if (s.recent !== null && s.n > 4) detail.push(`Last 4: ${formatNumber(s.recent)}`);
  if (s.sd !== null) detail.push(`Give or take ${formatNumber(s.sd)}`);
  return {
    ...base,
    value: formatNumber(s.mean),
    sub: `avg in ${plural(s.n, "match", "matches")}`,
    detail: detail.length ? detail.join(" · ") : null,
    proof: group.items,
    group,
  };
}

/** Every metric for one team, in the game's order. */
export function metricViews(stats: TeamStats, ctx: ViewContext): MetricView[] {
  return ctx.game.metrics.flatMap((def) => {
    const s = stats.metrics[def.id];
    return s ? [metricView(def, s, stats.trust[def.id] ?? null, ctx)] : [];
  });
}

/* ---------------------------------------------------------------- claims */

export interface ClaimView {
  check: ClaimCheck;
  items: PlayItem[];
  /** Matches where it fell short. */
  missed: ChipView[];
  /** Matches where it held. */
  held: ChipView[];
}

export function claimView(check: ClaimCheck, stats: TeamStats | undefined, ctx: ViewContext): ClaimView {
  const byMatch = new Map(stats?.matches.map((m) => [m.matchKey, m]));
  const group = chipGroup("", check.matches, ctx, check.metric, (m) =>
    formatValue(byMatch.get(m.matchKey)?.metrics[check.metric]?.value),
  );
  const missed: ChipView[] = [];
  const held: ChipView[] = [];
  check.matches.forEach((m, i) => (m.held ? held : missed).push(group.chips[i]));
  return { check, items: group.items, missed, held };
}

/* ---------------------------------------------------------------- consistency */

export interface ConsistencyView {
  label: string | null;
  metricLabel: string;
  sentence: string;
  bars: { matchKey: string; value: number; height: number; start: number; muted: boolean }[];
  items: PlayItem[];
}

export function consistencyView(stats: TeamStats, ctx: ViewContext): ConsistencyView | null {
  const id = stats.consistency.metric;
  const def = ctx.game.metrics.find((m) => m.id === id);
  const s = id ? stats.metrics[id] : undefined;
  if (!def || !s || s.summary !== "average") return null;
  const avg = s as AverageSummary;
  const group = chipGroup("", avg.matches, ctx, def.id, () => undefined);
  const values = avg.matches.map((m) => (typeof m.value === "number" ? m.value : 0));
  const max = Math.max(0, ...values);
  const sentence =
    stats.consistency.label && avg.mean !== null && avg.sd !== null
      ? `${def.label} ${formatNumber(avg.mean)}, give or take ${formatNumber(avg.sd)}`
      : `Needs 3 matches to tell. ${plural(avg.n, "match", "matches")} so far`;
  return {
    label: stats.consistency.label,
    metricLabel: def.label,
    sentence,
    items: group.items,
    bars: avg.matches.map((m, i) => ({
      matchKey: m.matchKey,
      value: values[i],
      height: max > 0 ? values[i] / max : 0,
      start: group.chips[i].start,
      muted: group.chips[i].muted,
    })),
  };
}

/* ---------------------------------------------------------------- matches */

export interface SummaryPart {
  text: string;
  bad: boolean;
}

/** "Auto fuel 6 · Teleop fuel 41 · End game · Points 62" from the headline metrics. */
export function matchSummary(game: GameConfig, tm: TeamMatch): SummaryPart[] {
  if (tm.noShow) return [{ text: "No show", bad: true }];
  const out: SummaryPart[] = [];
  for (const def of game.metrics) {
    if (!def.headline) continue;
    const v = tm.metrics[def.id]?.value;
    if (v == null) continue;
    const good = def.higherIsBetter !== false;
    if (typeof v === "boolean") {
      if (v) out.push({ text: def.label, bad: !good });
      else if (good) out.push({ text: `No ${def.label.toLowerCase()}`, bad: false });
    } else out.push({ text: `${def.label} ${tm.metrics[def.id]?.estimated ? "≈" : ""}${formatNumber(v)}`, bad: false });
  }
  return out;
}

/** A whole match from one report: the start of the match, then every tap that wasn't undone. */
export function reportPlayItems(r: {
  id: string;
  matchKey: string;
  team: number;
  station: Station;
  taps: { t: number; u?: 1 }[];
}): PlayItem[] {
  const start: MomentInput = { matchKey: r.matchKey, team: r.team, t: 0, label: "Match start", station: r.station };
  const taps: TapRef[] = r.taps
    .map((tap, i) => ({ reportId: r.id, tap: i, t: tap.t, undone: tap.u === 1 }))
    .filter((x) => !x.undone)
    .map(({ reportId, tap, t }) => ({ reportId, tap, t }))
    .sort((a, b) => a.t - b.t || a.tap - b.tap);
  return [start, ...taps];
}

export interface UpcomingMatch {
  match: TbaMatch;
  station: Station;
  partners: number[];
  opponents: number[];
}

const teamNum = (key: string) => Number(key.replace(/^frc/, "").replace(/[A-Z]$/, ""));

/** The team's matches that haven't been played, in order. */
export function upcomingMatches(bundle: Pick<EventBundle, "matches">, team: number): UpcomingMatch[] {
  return sortMatches(bundle.matches).flatMap((m) => {
    const station = stationOf(m, team);
    if (!station || played(m)) return [];
    const color = station.startsWith("red") ? "red" : "blue";
    const other = color === "red" ? "blue" : "red";
    return [
      {
        match: m,
        station,
        partners: m.alliances[color].team_keys.map(teamNum).filter((t) => t !== team),
        opponents: m.alliances[other].team_keys.map(teamNum),
      },
    ];
  });
}

/* ---------------------------------------------------------------- pit */

export interface PitRow {
  id: string;
  label: string;
  section: string | null;
  value: string;
}

/** A pit answer in words. Null when there's nothing to show. */
export function pitAnswer(field: FormField, v: unknown): string | null {
  if (v == null || v === "") return null;
  const input = field.input;
  switch (input.kind) {
    case "choice":
      return input.options.find((o) => o.value === v)?.label ?? String(v);
    case "multi": {
      const list = Array.isArray(v) ? v : [v];
      if (!list.length) return null;
      return list.map((x) => input.options.find((o) => o.value === x)?.label ?? String(x)).join(", ");
    }
    case "bool":
      return v === true ? "Yes" : v === false ? "No" : null;
    case "number":
      return typeof v === "number" && Number.isFinite(v) ? `${v}${input.unit ? ` ${input.unit}` : ""}` : null;
    case "scale":
      return typeof v === "number" ? `${v} of ${input.max}` : null;
    case "text": {
      const s = typeof v === "string" ? v.trim() : "";
      return s || null;
    }
    case "position":
      return null;
  }
}

/** The pit form's answers in form order, leaving out `skip` (claims shown elsewhere) and blanks. */
export function pitRows(game: GameConfig, fields: Record<string, unknown>, skip: Set<string> = new Set()): PitRow[] {
  return game.pit.flatMap((f) => {
    if (skip.has(f.id)) return [];
    const value = pitAnswer(f, fields[f.id]);
    return value === null ? [] : [{ id: f.id, label: f.label, section: f.section ?? null, value }];
  });
}
