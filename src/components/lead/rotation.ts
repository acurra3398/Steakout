import { STATIONS, type Station } from "@/game/types";

/**
 * Scouting assignments: who watches which robot in which match. Pure, no React,
 * no Dexie, so the rules are easy to test.
 *
 * Rules auto-fill keeps:
 * - Scouts work in shifts of `perShift` matches. Each shift picks `crewSize`
 *   scouts, fewest matches worked first, so breaks go around evenly.
 * - Inside a shift a scout keeps one station, so they sit in one spot.
 *   Stations rotate between shifts, so everyone watches red and blue.
 * - A crew bigger than 6 doubles up: the extra scouts take a second seat on
 *   686's partners and opponents (the robots in our next match).
 * - A crew smaller than 6 watches 686's partners and opponents first (our next
 *   two matches), then the teams with the least data. Teams the head scout marked
 *   "skip" (we already know them) and 686 itself come last, unless the skipped
 *   team plays with or against us soon.
 * - Nobody is ever on two robots in the same match.
 */

export interface PlanMatch {
  key: string;
  /** Team at each station. Null when the schedule doesn't say yet. */
  teams: Record<Station, number | null>;
}

export interface Seat {
  matchKey: string;
  station: Station;
  scoutId: string;
}

/** The assignment fields this file needs. Dexie rows fit. */
export interface AssignRow extends Seat {
  id: string;
  deletedAt?: number | null;
}

/** One row per scout per robot per match, so two head scouts making the same call merge into one. */
export const assignmentId = (matchKey: string, station: Station, scoutId: string) => `${matchKey}:${station}:${scoutId}`;

const seatKey = (s: Seat) => `${s.matchKey}|${s.station}|${s.scoutId}`;

/**
 * How much each robot matters, per match: teams in 686's next match (at or
 * after this one) score 2, teams in the one after score 1. Our own robot isn't
 * listed. `schedule` is every match in play order.
 */
export function focusTeams(schedule: PlanMatch[], ourTeam: number): Map<string, Map<number, number>> {
  const ours: number[] = [];
  schedule.forEach((m, i) => {
    if (STATIONS.some((s) => m.teams[s] === ourTeam)) ours.push(i);
  });
  const out = new Map<string, Map<number, number>>();
  let next = 0;
  schedule.forEach((m, i) => {
    while (next < ours.length && ours[next] < i) next++;
    const scores = new Map<number, number>();
    [ours[next], ours[next + 1]].forEach((idx, rank) => {
      if (idx === undefined) return;
      for (const s of STATIONS) {
        const team = schedule[idx].teams[s];
        if (team == null || team === ourTeam) continue;
        scores.set(team, Math.max(scores.get(team) ?? 0, 2 - rank));
      }
    });
    out.set(m.key, scores);
  });
  return out;
}

export interface AutoFillOptions {
  /** The matches to fill, in play order. */
  matches: PlanMatch[];
  /** Scout ids, in the order the head scout sees them. */
  scouts: string[];
  /** Matches per shift. */
  perShift: number;
  /** Scouts working each shift. The rest are on break. */
  crewSize: number;
  ourTeam: number;
  /** Every match in play order, so focus can look past the last filled match. Defaults to `matches`. */
  schedule?: PlanMatch[];
  /** Distinct scouted matches per team, excluding no-shows and discarded reports. */
  coverage?: ReadonlyMap<number, number>;
  /** Teams we already know well: only watched when they play with or against 686 soon. */
  skip?: ReadonlySet<number>;
  focusOnly?: boolean;
  watchUs?: boolean;
  previous?: Seat[];
  available?: Map<string, Set<string>>;
}

/** A plan for the matches. Doesn't look at what's already assigned. */
export function autoFill(opts: AutoFillOptions): Seat[] {
  const scouts = [...new Set(opts.scouts)];
  const { matches, ourTeam } = opts;
  if (!scouts.length || !matches.length) return [];
  const perShift = Math.max(1, Math.floor(opts.perShift) || 1);
  const crewSize = Math.min(scouts.length, Math.max(1, Math.floor(opts.crewSize) || 1));
  const coverage = new Map(opts.coverage);
  const focus = focusTeams(opts.schedule ?? matches, ourTeam);
  const order = new Map(scouts.map((s, i) => [s, i]));
  const worked = new Map(scouts.map((s) => [s, 0]));
  const lastShift = new Map(scouts.map((s) => [s, -1]));
  const out: Seat[] = [];
  const schedule = opts.schedule ?? matches;
  const first = schedule.findIndex((m) => m.key === matches[0].key);
  const history = schedule.slice(0, Math.max(0, first));
  for (const s of scouts) {
    const prior = new Set(opts.previous?.filter((a) => a.scoutId === s).map((a) => a.matchKey));
    worked.set(s, history.filter((m) => prior.has(m.key)).length);
    lastShift.set(
      s,
      history.reduce((last, m, i) => (prior.has(m.key) ? i - history.length : last), -history.length - 1),
    );
  }
  // Focus mode uses the last two opportunities before each of our matches.
  const targets = new Map<string, Set<number>>();
  if (opts.focusOnly)
    for (const [i, m] of schedule.entries()) {
      const teams = Object.values(m.teams);
      if (!teams.includes(ourTeam)) continue;
      for (const team of teams) {
        if (!team || team === ourTeam) continue;
        for (const prior of schedule
          .slice(0, i)
          .filter((p) => Object.values(p.teams).includes(team))
          .slice(-2)) {
          const set = targets.get(prior.key) ?? new Set<number>();
          targets.set(prior.key, set.add(team));
        }
      }
    }

  for (let shift = 0; shift * perShift < matches.length; shift++) {
    const block = matches.slice(shift * perShift, (shift + 1) * perShift);

    // Fewest matches worked, then the longest rest, then list order.
    const crew = [...scouts]
      .filter((s) => !opts.available?.has(s) || block.every((m) => opts.available!.get(s)!.has(m.key)))
      .sort((a, b) => worked.get(a)! - worked.get(b)! || lastShift.get(a)! - lastShift.get(b)! || order.get(a)! - order.get(b)!)
      .slice(0, crewSize)
      .sort((a, b) => order.get(a)! - order.get(b)!);

    // Who floats (doubles up) rotates too, so it isn't always the same people.
    const extra = Math.max(0, crew.length - STATIONS.length);
    const turn = extra ? (shift * extra) % crew.length : 0;
    const rotated = [...crew.slice(turn), ...crew.slice(0, turn)];
    const regulars = rotated.slice(0, STATIONS.length);
    const floaters = rotated.slice(STATIONS.length);

    let previous = new Map<string, Station>();
    for (const match of block) {
      const scores = focus.get(match.key) ?? new Map<number, number>();
      const score = (s: Station) => {
        const team = match.teams[s];
        if (team == null) return 0;
        if (team === ourTeam && opts.watchUs) return 3;
        if (opts.focusOnly) return targets.get(match.key)?.has(team) ? 2 : 0;
        return scores.get(team) ?? 0;
      };
      const seats = new Map<string, Station>();

      if (regulars.length === STATIONS.length && !opts.focusOnly) {
        regulars.forEach((scout, i) => seats.set(scout, STATIONS[(i + shift) % STATIONS.length]));
      } else {
        // Our partners and opponents first, then the least data. Skipped teams and 686 last.
        const count = (s: Station) => {
          const team = match.teams[s];
          return team == null ? Infinity : (coverage.get(team) ?? 0);
        };
        const tier = (s: Station) => {
          const team = match.teams[s];
          if (team == null) return 3;
          if (team === ourTeam && opts.watchUs) return -1;
          if (team === ourTeam || (opts.skip?.has(team) && score(s) === 0)) return 2;
          return score(s) > 0 ? 0 : 1;
        };
        const n = STATIONS.length;
        const turnOf = (i: number) => (((i - shift) % n) + n) % n;
        const ranked = STATIONS.map((s, i) => ({ s, i }))
          .sort((a, b) => tier(a.s) - tier(b.s) || score(b.s) - score(a.s) || count(a.s) - count(b.s) || turnOf(a.i) - turnOf(b.i))
          .filter(({ s }) => !opts.focusOnly || score(s) > 0)
          .slice(0, regulars.length)
          .map((x) => x.s);
        const open = new Set(ranked);
        const unseated: string[] = [];
        for (const scout of regulars) {
          const before = previous.get(scout);
          if (before && open.has(before)) {
            seats.set(scout, before);
            open.delete(before);
          } else unseated.push(scout);
        }
        const rest = ranked.filter((s) => open.has(s));
        rest.forEach((seat, i) => seats.set(unseated[i], seat));
      }

      // Floaters: a second scout on the robots that matter, one robot each.
      if (floaters.length) {
        const targets = STATIONS.filter((s) => score(s) > 0 && match.teams[s] !== ourTeam).sort(
          (a, b) => score(b) - score(a) || STATIONS.indexOf(a) - STATIONS.indexOf(b),
        );
        floaters.forEach((scout, i) => {
          if (targets[i]) seats.set(scout, targets[i]);
        });
      }

      for (const [scoutId, station] of seats) {
        out.push({ matchKey: match.key, station, scoutId });
        worked.set(scoutId, worked.get(scoutId)! + 1);
        lastShift.set(scoutId, shift);
      }
      // Project one observation per covered robot, even if double-scouted.
      for (const station of new Set(seats.values())) {
        const team = match.teams[station];
        if (team != null) coverage.set(team, (coverage.get(team) ?? 0) + 1);
      }
      previous = seats;
    }
  }
  return out;
}

/** What to change so the live rows in these matches become `wanted`. Duplicate rows are removed too. */
export function diffSeats(existing: AssignRow[], wanted: Seat[]): { remove: AssignRow[]; add: Seat[] } {
  const want = new Map(wanted.map((s) => [seatKey(s), s]));
  const kept = new Set<string>();
  const remove: AssignRow[] = [];
  for (const row of existing) {
    if (row.deletedAt) continue;
    const k = seatKey(row);
    if (want.has(k) && !kept.has(k)) kept.add(k);
    else remove.push(row);
  }
  const add = [...want.entries()].filter(([k]) => !kept.has(k)).map(([, s]) => s);
  return { remove, add };
}

/**
 * Set one cell (a robot in a match) to exactly these scouts. A scout who was on
 * another robot in the same match moves here. `inMatch` is that match's rows.
 */
export function setCell(
  inMatch: AssignRow[],
  matchKey: string,
  station: Station,
  scoutIds: string[],
): { remove: AssignRow[]; add: Seat[] } {
  const chosen = new Set(scoutIds);
  const live = inMatch.filter((r) => !r.deletedAt && r.matchKey === matchKey);
  const wanted: Seat[] = [];
  for (const row of live) {
    if (row.station === station) continue;
    // Keep other cells, except scouts moving into this one.
    if (!chosen.has(row.scoutId)) wanted.push({ matchKey, station: row.station, scoutId: row.scoutId });
  }
  for (const scoutId of chosen) wanted.push({ matchKey, station, scoutId });
  return diffSeats(live, wanted);
}

/** Scouts put on two different robots in one match. */
export function conflicts(rows: AssignRow[]): { matchKey: string; scoutId: string; stations: Station[] }[] {
  const by = new Map<string, Set<Station>>();
  for (const r of rows) {
    if (r.deletedAt) continue;
    const k = `${r.matchKey}|${r.scoutId}`;
    const set = by.get(k) ?? new Set<Station>();
    set.add(r.station);
    by.set(k, set);
  }
  const out: { matchKey: string; scoutId: string; stations: Station[] }[] = [];
  for (const [k, set] of by) {
    if (set.size < 2) continue;
    const [matchKey, scoutId] = k.split("|");
    out.push({ matchKey, scoutId, stations: STATIONS.filter((s) => set.has(s)) });
  }
  return out;
}
