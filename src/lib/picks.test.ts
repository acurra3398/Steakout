import { describe, expect, it } from "vitest";
import {
  bestAvailable,
  compareRanked,
  NOT_RANKED,
  pickList,
  planAppend,
  planMove,
  planMoveAfter,
  rebalance,
  sortRanked,
  type Ranked,
  type RankWrite,
} from "./picks";

/** Apply writes to a list, the way each device would after syncing them. */
function apply(list: Ranked[], writes: RankWrite[]): Ranked[] {
  const byTeam = new Map(list.map((e) => [e.team, { ...e }]));
  for (const w of writes) byTeam.set(w.team, { team: w.team, rank: w.rank });
  return [...byTeam.values()];
}
const order = (list: Ranked[]) => sortRanked(list).map((e) => e.team);

/** A list ranked in the given order with fresh keys. */
function listOf(teams: number[]): Ranked[] {
  return apply([], planAppend([], teams));
}

describe("order", () => {
  it("sorts by key byte by byte, then by team number", () => {
    const list = [
      { team: 254, rank: "a1" },
      { team: 1678, rank: "a0" },
      { team: 118, rank: "a1" },
      { team: 6328, rank: "Zz" },
    ];
    // "Z" (90) sorts before "a" (97), like the database's "C" collation.
    expect(order(list)).toEqual([6328, 1678, 118, 254]);
    expect(compareRanked({ team: 1, rank: "a0" }, { team: 2, rank: "a0" })).toBeLessThan(0);
  });

  it("splits ranked teams from the rest and keeps teams the event doesn't know", () => {
    const entries = [
      { team: 254, rank: "a1", deletedAt: null },
      { team: 1678, rank: "a0", deletedAt: null },
      { team: 9999, rank: "a2", deletedAt: null },
      { team: 118, rank: NOT_RANKED, deletedAt: null },
      { team: 33, rank: "a3", deletedAt: 5 },
    ];
    const { ranked, unranked } = pickList(entries, [33, 118, 254, 1678, 2056], (a, b) => b - a);
    expect(ranked.map((e) => e.team)).toEqual([1678, 254, 9999]);
    expect(unranked).toEqual([2056, 118, 33]);
  });
});

describe("planMove", () => {
  const start = () => listOf([254, 1678, 118, 6328, 2056]);

  it("moving a team writes only that team's row", () => {
    const list = start();
    const writes = planMove(list, 1678, 0);
    expect(writes).toHaveLength(1);
    expect(writes[0].team).toBe(1678);
    expect(order(apply(list, writes))).toEqual([1678, 254, 118, 6328, 2056]);
  });

  it("moves down, to the bottom, and into the middle", () => {
    const list = start();
    expect(order(apply(list, planMove(list, 254, 4)))).toEqual([1678, 118, 6328, 2056, 254]);
    expect(order(apply(list, planMove(list, 254, 99)))).toEqual([1678, 118, 6328, 2056, 254]);
    expect(order(apply(list, planMove(list, 2056, 2)))).toEqual([254, 1678, 2056, 118, 6328]);
    expect(order(apply(list, planMove(list, 254, 2)))).toEqual([1678, 118, 254, 6328, 2056]);
  });

  it("does nothing when the team is already there", () => {
    const list = start();
    expect(planMove(list, 118, 2)).toEqual([]);
  });

  it("adds a team that isn't ranked yet", () => {
    const list = start();
    expect(order(apply(list, planMove(list, 33, 1)))).toEqual([254, 33, 1678, 118, 6328, 2056]);
    expect(order(apply([], planMove([], 33, 5)))).toEqual([33]);
  });

  it("two people moving different teams at once both stick", () => {
    const list = start();
    // Both phones start from the same list and neither has the other's change yet.
    const alice = planMove(list, 6328, 0); // 6328 to #1
    const bob = planMove(list, 254, 4); // 254 to the bottom
    const merged = apply(apply(list, alice), bob);
    expect(order(merged)).toEqual([6328, 1678, 118, 2056, 254]);
    // Order of arrival doesn't matter.
    expect(order(apply(apply(list, bob), alice))).toEqual(order(merged));
  });

  it("two devices making the same key between the same neighbours: team number breaks the tie", () => {
    const list = start();
    const alice = planMove(list, 6328, 1); // between 254 and 1678
    const bob = planMove(list, 2056, 1); // the same gap, on another phone
    expect(alice[0].rank).toBe(bob[0].rank);
    const merged = apply(apply(list, alice), bob);
    expect(order(merged)).toEqual([254, 2056, 6328, 1678, 118]);
    expect(order(apply(apply(list, bob), alice))).toEqual([254, 2056, 6328, 1678, 118]);
  });

  it("moving into the middle of a tie re-keys the tied teams below the gap and keeps the rest", () => {
    // 2056 and 6328 share a key, as after the test above.
    const list = start();
    const tied = apply(apply(list, planMove(list, 6328, 1)), planMove(list, 2056, 1));
    expect(order(tied)).toEqual([254, 2056, 6328, 1678, 118]);

    const writes = planMove(tied, 118, 2); // between 2056 and 6328
    expect(writes.map((w) => w.team)).toEqual([118, 6328]);
    const after = apply(tied, writes);
    expect(order(after)).toEqual([254, 2056, 118, 6328, 1678]);
    // Every key is now different, so the next move is one write again.
    expect(new Set(after.map((e) => e.rank)).size).toBe(after.length);
    expect(planMove(after, 254, 3)).toHaveLength(1);
  });

  it("handles a three-way tie in the middle of the list", () => {
    const list = [
      { team: 1, rank: "a0" },
      { team: 2, rank: "a1" },
      { team: 3, rank: "a1" },
      { team: 4, rank: "a1" },
      { team: 5, rank: "a2" },
    ];
    const after = apply(list, planMove(list, 5, 2)); // between 2 and 3
    expect(order(after)).toEqual([1, 2, 5, 3, 4]);
    const top = apply(list, planMove(list, 5, 1)); // between 1 and the tie: no re-key needed
    expect(order(top)).toEqual([1, 5, 2, 3, 4]);
    expect(planMove(list, 5, 1)).toHaveLength(1);
  });

  it("starts the order over when a key is broken", () => {
    const list = [
      { team: 1, rank: "a0" },
      { team: 2, rank: "!!" },
      { team: 3, rank: "a2" },
    ];
    const writes = planMove(list, 3, 1); // between "!!" and "a0"
    expect(order(apply(list, writes))).toEqual([2, 3, 1]);
  });

  it("stays in order over many random moves, one write each", () => {
    let seed = 7;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const teams = Array.from({ length: 30 }, (_, i) => 100 + i);
    let list = listOf(teams);
    let expected = [...teams];
    for (let i = 0; i < 500; i++) {
      const team = expected[Math.floor(rand() * expected.length)];
      const to = Math.floor(rand() * expected.length);
      const writes = planMove(list, team, to);
      expect(writes.length).toBeLessThanOrEqual(1);
      list = apply(list, writes);
      expected = expected.filter((t) => t !== team);
      expected.splice(to, 0, team);
      expect(order(list)).toEqual(expected);
    }
    // Keys stay short enough for a phone list.
    expect(Math.max(...list.map((e) => e.rank.length))).toBeLessThan(40);
  });
});

describe("planMoveAfter", () => {
  it("places after a neighbour by team, so a list that changed meanwhile still gets the intent", () => {
    const list = listOf([254, 1678, 118, 6328]);
    expect(order(apply(list, planMoveAfter(list, 6328, 254)))).toEqual([254, 6328, 1678, 118]);
    expect(order(apply(list, planMoveAfter(list, 254, null)))).toEqual([254, 1678, 118, 6328]);
    expect(order(apply(list, planMoveAfter(list, 254, 118)))).toEqual([1678, 118, 254, 6328]);
    // The neighbour isn't on the list (someone took it off meanwhile): to the bottom.
    expect(order(apply(list, planMoveAfter(list, 254, 9999)))).toEqual([1678, 118, 6328, 254]);
  });
});

describe("planAppend and rebalance", () => {
  it("adds teams at the bottom in the given order and skips ones already ranked", () => {
    const list = listOf([254, 1678]);
    const writes = planAppend(list, [118, 254, 6328, 118]);
    expect(writes.map((w) => w.team)).toEqual([118, 6328]);
    expect(order(apply(list, writes))).toEqual([254, 1678, 118, 6328]);
  });

  it("makes the same keys on every device for the same order, so two people seeding agree", () => {
    expect(planAppend([], [254, 1678, 118])).toEqual(planAppend([], [254, 1678, 118]));
  });

  it("rebalance writes only rows whose key changes", () => {
    const list = listOf([1, 2, 3]);
    expect(rebalance(list, [1, 2, 3])).toEqual([]);
    expect(order(apply(list, rebalance(list, [3, 1, 2])))).toEqual([3, 1, 2]);
  });
});

describe("bestAvailable", () => {
  it("is the highest team nobody picked and that isn't do-not-pick", () => {
    const list = listOf([254, 1678, 118]).map((e) => ({
      ...e,
      picked: e.team === 254,
      dnp: e.team === 1678,
    }));
    expect(bestAvailable(list)?.team).toBe(118);
    expect(bestAvailable(list.map((e) => ({ ...e, picked: true })))).toBeNull();
  });
});
