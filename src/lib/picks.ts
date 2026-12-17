/**
 * The shared pick list's order. Pure functions: no React, no Dexie.
 *
 * Every team has its own PickEntry row (id `${eventKey}:${team}`), and its place
 * in the list is a fractional-indexing key in `rank`. Moving a team writes only
 * that team's row, so two people moving two different teams at once both stick.
 *
 * - `rank === ""` (NOT_RANKED) means the team isn't on the list yet. The row can
 *   still exist to carry a do-not-pick or picked mark.
 * - Order: `rank` byte by byte (the database's "C" collation, and JavaScript's `<`
 *   on these ASCII keys), then team number. Two devices can make the same key for
 *   different teams (each dropped a team between the same neighbours before they
 *   synced). The team number settles that tie the same way on every screen, and
 *   the next move into the tie gives the tied teams fresh keys (see planMove).
 */
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";

export const NOT_RANKED = "";

/**
 * What someone last did to a team's row, saved in PickEntry.lastAction so the
 * list can say "Priya moved this 2 min ago". Stored as plain text so a newer app
 * can add verbs without older phones rejecting the row.
 */
export type PickAction = "moved" | "added" | "removed" | "seeded" | "dnp" | "undnp" | "picked" | "unpicked" | "restored";

export interface Ranked {
  team: number;
  rank: string;
}

/** A row to write: this team gets this key. */
export interface RankWrite {
  team: number;
  rank: string;
}

export function isRanked(e: { rank: string } | null | undefined): boolean {
  return !!e && e.rank !== NOT_RANKED;
}

/** Rank key by byte, then team number. The same order on every device. */
export function compareRanked(a: Ranked, b: Ranked): number {
  if (a.rank !== b.rank) return a.rank < b.rank ? -1 : 1;
  return a.team - b.team;
}

/** Ranked rows only, in list order. Doesn't change the input. */
export function sortRanked<T extends Ranked>(entries: readonly T[]): T[] {
  return entries.filter(isRanked).sort(compareRanked);
}

/**
 * The list for one event: ranked rows in order, then every other team.
 * `teams` is everyone at the event; a ranked row for a team that isn't in it
 * still shows (the event download can lag behind the list). Deleted rows count
 * as not there. `unrankedOrder` sorts the rest (EPA, say); team number by default.
 */
export function pickList<T extends Ranked & { deletedAt?: number | null }>(
  entries: readonly T[],
  teams: readonly number[],
  unrankedOrder: (a: number, b: number) => number = (a, b) => a - b,
): { ranked: T[]; unranked: number[] } {
  const live = entries.filter((e) => !e.deletedAt);
  const ranked = sortRanked(live);
  const onList = new Set(ranked.map((e) => e.team));
  const rest = new Set<number>();
  for (const t of teams) if (!onList.has(t)) rest.add(t);
  for (const e of live) if (!onList.has(e.team)) rest.add(e.team);
  return { ranked, unranked: [...rest].sort(unrankedOrder) };
}

/** Fresh keys for a whole order. Writes only the rows whose key changes. */
export function rebalance(current: readonly Ranked[], order: readonly number[]): RankWrite[] {
  const keys = generateNKeysBetween(null, null, order.length);
  const had = new Map(current.map((e) => [e.team, e.rank]));
  return order.map((team, i) => ({ team, rank: keys[i] })).filter((w) => had.get(w.team) !== w.rank);
}

/**
 * The writes that put `team` at `index` (0-based) in the list. Works for a team
 * that's already ranked (a move) and one that isn't (an add). Usually one write:
 * the team itself.
 *
 * When both neighbours have the same key (a tie from two devices), no key fits
 * between them, so the tied teams after the gap get fresh keys too. If a key is
 * broken (not a fractional index), the whole list gets fresh keys.
 */
export function planMove(ranked: readonly Ranked[], team: number, index: number): RankWrite[] {
  const sorted = sortRanked(ranked);
  const from = sorted.findIndex((e) => e.team === team);
  const others = sorted.filter((e) => e.team !== team);
  const to = Math.min(Math.max(0, Math.round(index)), others.length);
  if (from === to) return [];
  try {
    const lo = others[to - 1]?.rank ?? null;
    const hi = others[to]?.rank ?? null;
    if (lo === null || hi === null || lo !== hi) return [{ team, rank: generateKeyBetween(lo, hi) }];
    // A tie straddles the gap. Re-key the mover and the tied teams below the gap,
    // between the tie and the next different key. Teams above keep their keys.
    let end = to;
    while (end < others.length && others[end].rank === hi) end++;
    const keys = generateNKeysBetween(lo, others[end]?.rank ?? null, end - to + 1);
    return [{ team, rank: keys[0] }, ...others.slice(to, end).map((e, i) => ({ team: e.team, rank: keys[i + 1] }))];
  } catch {
    const order = others.map((e) => e.team);
    order.splice(to, 0, team);
    return rebalance(sorted, order);
  }
}

/** Put `team` right after `after` (null: at the top). Where `after` isn't ranked, at the bottom. */
export function planMoveAfter(ranked: readonly Ranked[], team: number, after: number | null): RankWrite[] {
  if (after === null) return planMove(ranked, team, 0);
  const others = sortRanked(ranked).filter((e) => e.team !== team);
  const i = others.findIndex((e) => e.team === after);
  return planMove(ranked, team, i === -1 ? others.length : i + 1);
}

/** Add teams to the bottom of the list, in this order. Teams already ranked are skipped. */
export function planAppend(ranked: readonly Ranked[], teams: readonly number[]): RankWrite[] {
  const sorted = sortRanked(ranked);
  const onList = new Set(sorted.map((e) => e.team));
  const add = [...new Set(teams)].filter((t) => !onList.has(t));
  if (!add.length) return [];
  try {
    const keys = generateNKeysBetween(sorted.at(-1)?.rank ?? null, null, add.length);
    return add.map((team, i) => ({ team, rank: keys[i] }));
  } catch {
    return rebalance(sorted, [...sorted.map((e) => e.team), ...add]);
  }
}

/**
 * The team to pick next: the highest one nobody has picked and that isn't
 * marked do-not-pick. Null when everyone left is taken or marked.
 */
export function bestAvailable<T extends Ranked & { picked: boolean; dnp: boolean }>(ranked: readonly T[]): T | null {
  return sortRanked(ranked).find((e) => !e.picked && !e.dnp) ?? null;
}

/** "moved this", "crossed this off": the verb for a row's last change. */
export function describeAction(action: string | null | undefined): string {
  switch (action) {
    case "moved":
      return "moved this";
    case "added":
      return "added this to the list";
    case "removed":
      return "took this off the list";
    case "seeded":
      return "ranked this by EPA";
    case "dnp":
      return "marked this do not pick";
    case "undnp":
      return "cleared do not pick";
    case "picked":
      return "crossed this off";
    case "unpicked":
    case "restored":
      return "put this back";
    default:
      return "changed this";
  }
}
