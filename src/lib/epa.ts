import { compareSchedule, teamFromKey } from "./tba/normalize";
import type { TbaMatch, TeamEpa } from "./tba/types";

/**
 * Our own EPA (Expected Points Added), for when Statbotics is down.
 *
 * This is a cut-down copy of Statbotics' published EPA model
 * (statbotics.io/blog/epa). The idea: every robot "adds" some points to its
 * alliance's score. An alliance is expected to score the sum of its three
 * robots' EPAs. After each match, every robot's EPA moves a little toward
 * whatever would have predicted that match better.
 *
 * 1. Start. Every team starts at the same prior: the mean alliance score of
 *    the first matches in the data, divided by 3 (one third of an average
 *    alliance). Callers can pass their own prior instead.
 * 2. Predict. For each played match, in time order, an alliance's predicted
 *    score is the sum of its robots' current EPAs.
 * 3. Compare. The error is the alliance's real score minus the predicted one.
 *    The real score leaves out penalty points the other alliance gave away
 *    (TBA's `foulPoints` on this alliance's breakdown), because a robot didn't
 *    earn those.
 * 4. Update. Each robot's EPA moves by k * error / 3, so the alliance as a
 *    whole moves k of the way toward the real score. k is 0.5 for a team's
 *    first 6 matches (we know little, so learn fast), then 0.33. Playoff
 *    matches count half, because alliances play differently there.
 *
 * Skipped: unplayed matches (score -1). Surrogates count like anyone else.
 *
 * Not modelled (Statbotics does these): carrying last season's EPA over, a k
 * that slides down gradually, per-phase (auto/teleop/endgame) EPAs, and
 * margin-based updates. So auto, teleop and endgame are always null here.
 *
 * Note: with a season's worth of one event's teams, partners and opponents who
 * aren't at the event are only seen in the matches they shared with event
 * teams. Their EPAs are rougher, but they only feed the predictions.
 */

export const EPA_PRIOR_MATCHES = 20;
export const K_EARLY = 0.5;
export const K_LATE = 0.33;
export const EARLY_MATCHES = 6;
export const PLAYOFF_WEIGHT = 0.5;

export interface EpaOptions {
  /** Starting EPA for every team. Default: the mean no-foul alliance score of the first matches, divided by 3. */
  prior?: number;
  /** Teams to always return. A listed team with no played matches gets the prior. */
  teams?: number[];
}

type Color = "red" | "blue";
const COLORS: Color[] = ["red", "blue"];

/** Unix seconds the match was played, or was meant to be. Null when TBA has no time at all. */
export function matchTime(m: Pick<TbaMatch, "actual_time" | "time" | "predicted_time">): number | null {
  return m.actual_time ?? m.time ?? m.predicted_time ?? null;
}

/**
 * A total order on matches: by time (matches with no time go last), then
 * event, level, set, match number, and key. Total means the sorted result
 * never depends on the order the matches came in.
 */
export function compareByTime(a: TbaMatch, b: TbaMatch): number {
  const ta = matchTime(a) ?? Number.POSITIVE_INFINITY;
  const tb = matchTime(b) ?? Number.POSITIVE_INFINITY;
  if (ta !== tb) return ta < tb ? -1 : 1;
  if (a.event_key !== b.event_key) return a.event_key < b.event_key ? -1 : 1;
  return compareSchedule(a, b);
}

/**
 * One copy of each match key. When copies differ, keep the most complete one
 * (has a score breakdown, then has been played), so the choice doesn't depend
 * on which team's list it came from.
 */
export function dedupeMatches(matches: TbaMatch[]): TbaMatch[] {
  const rank = (m: TbaMatch) => (m.score_breakdown ? 2 : 0) + (isPlayed(m) ? 1 : 0);
  const byKey = new Map<string, TbaMatch>();
  for (const m of matches) {
    const seen = byKey.get(m.key);
    if (!seen || rank(m) > rank(seen)) byKey.set(m.key, m);
  }
  return [...byKey.values()];
}

/** Both alliances have a real score. TBA uses -1 for "not played yet". */
export function isPlayed(m: TbaMatch): boolean {
  const r = m.alliances?.red?.score;
  const b = m.alliances?.blue?.score;
  return typeof r === "number" && typeof b === "number" && r >= 0 && b >= 0;
}

/**
 * The alliance's score without the penalty points it was handed. In TBA's
 * breakdowns, `red.foulPoints` is what red got for blue's fouls (it is part of
 * red's total), so we subtract the alliance's own field.
 */
export function noFoulScore(m: TbaMatch, color: Color): number {
  const score = m.alliances[color].score;
  const fouls = m.score_breakdown?.[color]?.foulPoints;
  return typeof fouls === "number" && Number.isFinite(fouls) ? score - fouls : score;
}

/** Played matches, one copy each, in time order. */
function playedInOrder(matches: TbaMatch[]): TbaMatch[] {
  return dedupeMatches(matches).filter(isPlayed).sort(compareByTime);
}

/** Mean no-foul alliance score over the first `EPA_PRIOR_MATCHES` played matches, divided by 3. */
export function defaultPrior(matches: TbaMatch[]): number | null {
  const first = playedInOrder(matches).slice(0, EPA_PRIOR_MATCHES);
  const scores = first.flatMap((m) => COLORS.map((c) => noFoulScore(m, c)));
  if (!scores.length) return null;
  return scores.reduce((s, x) => s + x, 0) / scores.length / 3;
}

/**
 * EPA for every team in the matches (and every team in `opts.teams`).
 * Input order doesn't matter: matches are de-duplicated by key and sorted by
 * time here. Returns {} when there's nothing to go on (no played matches and
 * no prior given).
 */
export function computeEpa(matches: TbaMatch[], opts: EpaOptions = {}): Record<number, TeamEpa> {
  const played = playedInOrder(matches);
  const prior = opts.prior ?? defaultPrior(played);
  if (prior === null) return {};

  // Keyed by TBA team key so offseason "B" robots ("frc686B") stay separate
  // from the main robot. Only plain numbers are returned.
  const epa = new Map<string, number>();
  const count = new Map<string, number>(); // matches played so far, per team
  const get = (t: string) => epa.get(t) ?? prior;

  for (const m of played) {
    const weight = m.comp_level === "qm" ? 1 : PLAYOFF_WEIGHT;
    // Work out both alliances before changing anything.
    const updates: [string, number][] = [];
    for (const color of COLORS) {
      const teams = m.alliances[color].team_keys;
      if (!teams.length) continue;
      const predicted = teams.reduce((s, t) => s + get(t), 0);
      const error = noFoulScore(m, color) - predicted;
      for (const t of teams) {
        const k = ((count.get(t) ?? 0) < EARLY_MATCHES ? K_EARLY : K_LATE) * weight;
        // teams.length is 3 in every real match; dividing by it keeps the
        // alliance total moving by k * error even if TBA lists fewer.
        updates.push([t, get(t) + (k * error) / teams.length]);
      }
    }
    for (const [t, value] of updates) {
      epa.set(t, value);
      count.set(t, (count.get(t) ?? 0) + 1);
    }
  }

  const out: Record<number, TeamEpa> = {};
  const put = (team: number, total: number) => {
    out[team] = { team, total, auto: null, teleop: null, endgame: null, source: "steakout" };
  };
  for (const [key, total] of epa) {
    const team = teamFromKey(key);
    if (team !== null) put(team, total);
  }
  for (const team of opts.teams ?? []) if (!(team in out)) put(team, prior);
  return out;
}
