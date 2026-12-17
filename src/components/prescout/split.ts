/**
 * Splitting an event's teams between pre-scouts. Pure, so it's easy to test.
 *
 * Even: every scout gets the same number of teams, give or take one.
 * Stable: a team stays with its current scout whenever that scout is still
 * pre-scouting and isn't over their share, so splitting again after adding or
 * removing someone moves as few teams (and their notes) as possible.
 */

/** How many teams each scout should get, in the order given: the first `n % k` get one extra. */
export function shares(teamCount: number, scoutCount: number): number[] {
  if (scoutCount <= 0) return [];
  const base = Math.floor(teamCount / scoutCount);
  const extra = teamCount % scoutCount;
  return Array.from({ length: scoutCount }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Who pre-scouts which team.
 * @param teams the event's teams to hand out
 * @param scouts who is pre-scouting, in a fixed order (ties go to the earlier scout)
 * @param current who has each team now
 * @returns team -> scout id, for every team (empty when there are no scouts)
 */
export function splitTeams(teams: number[], scouts: string[], current: ReadonlyMap<number, string>): Map<number, string> {
  const out = new Map<number, string>();
  const order = [...new Set(scouts)];
  if (order.length === 0) return out;
  const sorted = [...new Set(teams)].sort((a, b) => a - b);

  // What each chosen scout already has, in team order.
  const kept = new Map(order.map((s) => [s, [] as number[]]));
  for (const team of sorted) {
    const who = current.get(team);
    if (who !== undefined) kept.get(who)?.push(team);
  }

  // Extra slots go to whoever already holds the most, so fewer teams move.
  const byHeld = order
    .map((s, i) => ({ s, i, held: kept.get(s)!.length }))
    .sort((a, b) => b.held - a.held || a.i - b.i);
  const quota = new Map<string, number>();
  shares(sorted.length, order.length).forEach((q, i) => quota.set(byHeld[i].s, q));

  // Keep what fits; the rest goes back in the pool.
  const pool: number[] = [];
  for (const s of order) {
    const mine = kept.get(s)!;
    const q = quota.get(s)!;
    mine.slice(0, q).forEach((t) => out.set(t, s));
    pool.push(...mine.slice(q));
  }
  for (const team of sorted) if (!out.has(team) && !pool.includes(team)) pool.push(team);
  pool.sort((a, b) => a - b);

  // Hand out the pool one team at a time to whoever has the most room left.
  const room = new Map(order.map((s) => [s, quota.get(s)! - kept.get(s)!.slice(0, quota.get(s)!).length]));
  for (const team of pool) {
    let best: string | null = null;
    for (const s of order) if (room.get(s)! > 0 && (best === null || room.get(s)! > room.get(best)!)) best = s;
    if (best === null) break;
    out.set(team, best);
    room.set(best, room.get(best)! - 1);
  }
  return out;
}

/** Teams whose scout changes between two splits (assigned, moved or taken back). */
export function changedTeams(before: ReadonlyMap<number, string>, after: ReadonlyMap<number, string>): number[] {
  const teams = new Set([...before.keys(), ...after.keys()]);
  return [...teams].filter((t) => before.get(t) !== after.get(t)).sort((a, b) => a - b);
}
