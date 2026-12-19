import type { ActionDef, GameConfig, MetricContext, MetricResult, TapRef } from "@/game/types";
import type { EstimateRate } from "./estimates";
import type { Report } from "@/lib/model";

/** Per-game lookups, built once per config object. */
interface GameIndex {
  actions: Map<string, ActionDef>;
  /** Phases sorted by start, in tenths. */
  phases: { id: string; start: number }[];
}

const indexCache = new WeakMap<GameConfig, GameIndex>();

function gameIndex(game: GameConfig): GameIndex {
  let idx = indexCache.get(game);
  if (!idx) {
    idx = {
      actions: new Map(game.actions.map((a) => [a.code, a])),
      phases: [...game.phases].sort((a, b) => a.start - b.start).map((p) => ({ id: p.id, start: p.start * 10 })),
    };
    indexCache.set(game, idx);
  }
  return idx;
}

/**
 * The phase a moment falls in. `t` is tenths of a second; phases are in seconds.
 * A phase runs from its start (inclusive) to the next phase's start. Anything at
 * or after the last phase's end counts in the last phase; anything before the
 * first phase counts in the first.
 */
export function phaseOf(game: GameConfig, t: number): string {
  const { phases } = gameIndex(game);
  if (phases.length === 0) return "";
  let id = phases[0].id;
  for (const p of phases) {
    if (t >= p.start) id = p.id;
    else break;
  }
  return id;
}

/** A held button counts as the seconds it was held, never less than one (a quick tap). */
export const heldSeconds = (d: number | undefined) => Math.max(1, (d ?? 0) / 10);

/**
 * A MetricContext for one report.
 *
 * - Undone taps (`u: 1`) are dropped; the rest are sorted by time (ties keep
 *   tap order). `index` is the tap's position in `report.taps`.
 * - `count` sums `value` (default 1) of count actions on a counter. Codes no
 *   longer in the config are ignored. Evidence: every tap that added to it.
 * - `find` returns taps with those codes. For toggle actions only the taps that
 *   turn it on count: the 1st, 3rd, 5th... tap of that code, after undone taps
 *   are dropped. Phase filters apply to the tap's own time.
 * - `noShow` is passed through; `computeMetrics` turns every value into null.
 */
export function buildContext(report: Report, game: GameConfig, rates?: Record<string, EstimateRate | number>): MetricContext {
  const { actions } = gameIndex(game);
  const reportId = report.id;

  const taps: MetricContext["taps"] = [];
  report.taps.forEach((tap, index) => {
    if (tap.u === 1) return;
    const entry: MetricContext["taps"][number] = { index, t: tap.t, code: tap.c };
    if (tap.x !== undefined) entry.x = tap.x;
    if (tap.y !== undefined) entry.y = tap.y;
    if (tap.d !== undefined) entry.d = tap.d;
    taps.push(entry);
  });
  taps.sort((a, b) => a.t - b.t || a.index - b.index);

  const phase = taps.map((tap) => phaseOf(game, tap.t));
  // For toggles: false on the taps that turn it off.
  const turnsOn = new Array<boolean>(taps.length).fill(true);
  const toggleState = new Map<string, boolean>();
  taps.forEach((tap, i) => {
    if (actions.get(tap.code)?.kind !== "toggle") return;
    const on = !toggleState.get(tap.code);
    toggleState.set(tap.code, on);
    turnsOn[i] = on;
  });

  const ref = (i: number): TapRef => ({ reportId, tap: taps[i].index, t: taps[i].t });
  const inPhases = (i: number, phases?: string[]) => !phases || phases.length === 0 || phases.includes(phase[i]);

  return {
    reportId,
    taps,
    fields: report.fields,
    noShow: report.noShow,
    phaseOf: (t) => phaseOf(game, t),
    count(counter, phases) {
      let value = 0;
      const evidence: TapRef[] = [];
      for (let i = 0; i < taps.length; i++) {
        const a = actions.get(taps[i].code);
        if (!a || a.kind !== "count" || a.counter !== counter || !inPhases(i, phases)) continue;
        value += a.timed ? heldSeconds(taps[i].d) : (a.value ?? 1);
        evidence.push(ref(i));
      }
      return { value, evidence };
    },
    estimate(id) {
      const def = game.estimates?.find((e) => e.id === id);
      if (!def) return { value: 0, evidence: [] };
      const taps = this.count(def.counter, def.phases);
      const n = taps.value as number;
      const rate = rates?.[id];
      const info: EstimateRate = typeof rate === "object" ? rate : { rate: rate ?? def.fallbackRate, source: "fallback" };
      return { value: n * info.rate, evidence: taps.evidence, ...(n > 0 ? { estimated: true, sources: [info.source], officialZero: info.officialZero } : {}) };
    },
    find(codes, phases) {
      const set = new Set(codes);
      const out: TapRef[] = [];
      for (let i = 0; i < taps.length; i++) {
        if (!set.has(taps[i].code) || !turnsOn[i] || !inPhases(i, phases)) continue;
        out.push(ref(i));
      }
      return out;
    },
  };
}

function cleanValue(v: unknown): number | boolean | null {
  if (typeof v === "boolean") return v;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  return null;
}

/** Dedupe by (report, tap) and sort by time, so playback runs in order. */
export function tidyEvidence(evidence: TapRef[]): TapRef[] {
  const seen = new Set<string>();
  const out: TapRef[] = [];
  for (const e of evidence) {
    const k = `${e.reportId}\u0000${e.tap}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out.sort((a, b) => a.t - b.t || (a.reportId < b.reportId ? -1 : a.reportId > b.reportId ? 1 : a.tap - b.tap));
}

// Teleop fuel and play include the endgame. Tower outcomes depend on endgame alone.
export function missedMetric(report: Report, metric: string) {
  const missed = report.fields.missed;
  if (!Array.isArray(missed) || !missed.length) return false;
  if ((metric === "climbLevel" || metric === "endgame") && typeof report.fields.verifiedTower === "string" && /^[0-3]$/.test(report.fields.verifiedTower)) return false;
  if (metric === "autoClimb" && typeof report.fields.verifiedAutoClimb === "boolean") return false;
  if (metric.startsWith("auto")) return missed.includes("auto");
  if (metric === "endgame" || metric === "climbLevel") return missed.includes("endgame");
  if (["teleopFuel", "passes", "defense"].includes(metric)) return missed.includes("teleop") || missed.includes("endgame");
  return true;
}

/**
 * Every metric in the game for one report. No-show reports get null for every
 * metric with no evidence. A metric that throws or returns something that isn't
 * a finite number or a boolean gets null too, so one bad metric can't take the
 * whole team page down.
 */
export function computeMetrics(report: Report, game: GameConfig, ctx: MetricContext = buildContext(report, game)): Record<string, MetricResult> {
  const out: Record<string, MetricResult> = {};
  for (const m of game.metrics) {
    if (report.noShow || missedMetric(report, m.id)) {
      out[m.id] = { value: null, evidence: [] };
      continue;
    }
    try {
      const r = m.compute(ctx);
      out[m.id] = { value: cleanValue(r?.value), evidence: tidyEvidence(r?.evidence ?? []), ...(r?.estimated ? { estimated: true, sources: r.sources } : {}) };
    } catch {
      out[m.id] = { value: null, evidence: [] };
    }
  }
  return out;
}
