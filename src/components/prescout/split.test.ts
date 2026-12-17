import { describe, expect, it } from "vitest";
import { changedTeams, shares, splitTeams } from "./split";

const teams = (n: number, from = 100) => Array.from({ length: n }, (_, i) => from + i);

function counts(split: Map<number, string>) {
  const c = new Map<string, number>();
  for (const s of split.values()) c.set(s, (c.get(s) ?? 0) + 1);
  return c;
}

describe("shares", () => {
  it("splits evenly, extras first", () => {
    expect(shares(10, 3)).toEqual([4, 3, 3]);
    expect(shares(9, 3)).toEqual([3, 3, 3]);
    expect(shares(2, 4)).toEqual([1, 1, 0, 0]);
  });
  it("has no shares without scouts", () => {
    expect(shares(10, 0)).toEqual([]);
  });
});

describe("splitTeams", () => {
  it("gives every team to exactly one scout, evenly", () => {
    const split = splitTeams(teams(35), ["a", "b", "c", "d"], new Map());
    expect(split.size).toBe(35);
    const c = counts(split);
    expect([...c.values()].sort()).toEqual([8, 9, 9, 9]);
  });

  it("returns nothing without scouts", () => {
    expect(splitTeams(teams(10), [], new Map()).size).toBe(0);
  });

  it("is the same when run twice", () => {
    const first = splitTeams(teams(36), ["a", "b", "c"], new Map());
    const again = splitTeams(teams(36), ["a", "b", "c"], first);
    expect(changedTeams(first, again)).toEqual([]);
  });

  it("moves only a fair share to a new scout", () => {
    const first = splitTeams(teams(36), ["a", "b", "c"], new Map());
    const next = splitTeams(teams(36), ["a", "b", "c", "d"], first);
    expect(counts(next).get("d")).toBe(9);
    // Only the 9 teams that went to d moved.
    expect(changedTeams(first, next)).toHaveLength(9);
    for (const t of changedTeams(first, next)) expect(next.get(t)).toBe("d");
  });

  it("hands out only the teams of a scout who left", () => {
    const first = splitTeams(teams(36), ["a", "b", "c", "d"], new Map());
    const next = splitTeams(teams(36), ["a", "b", "c"], first);
    const moved = changedTeams(first, next);
    expect(moved).toHaveLength(9);
    for (const t of moved) expect(first.get(t)).toBe("d");
    expect([...counts(next).values()]).toEqual([12, 12, 12]);
  });

  it("keeps hand-picked teams when they fit, and evens out the rest", () => {
    const current = new Map<number, string>([
      [100, "b"],
      [101, "b"],
      [102, "b"],
      [103, "b"],
      [104, "b"],
    ]);
    const split = splitTeams(teams(9), ["a", "b", "c"], current);
    expect([...counts(split).values()].sort()).toEqual([3, 3, 3]);
    // b keeps three of its five.
    expect([100, 101, 102].map((t) => split.get(t))).toEqual(["b", "b", "b"]);
  });

  it("ignores scouts it isn't told about", () => {
    const split = splitTeams(teams(4), ["a", "b"], new Map([[100, "gone"]]));
    expect(new Set(split.values())).toEqual(new Set(["a", "b"]));
  });

  it("handles more scouts than teams", () => {
    const split = splitTeams(teams(2), ["a", "b", "c"], new Map());
    expect(split.size).toBe(2);
    expect([...counts(split).values()]).toEqual([1, 1]);
  });

  it("drops duplicate teams and scouts", () => {
    const split = splitTeams([5, 5, 6], ["a", "a"], new Map());
    expect([...split]).toEqual([
      [5, "a"],
      [6, "a"],
    ]);
  });
});
