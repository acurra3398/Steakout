import { describe, expect, it } from "vitest";
import {
  crossOffText,
  DEMO_SELECTION_MOVES,
  demoSelection,
  fromNexus,
  fromTba,
  pickSource,
  planCrossOffs,
  playoffsStarted,
  RESTORED,
  shouldFollow,
  teamNumberOf,
} from "./alliances";

const row = (team: number, picked = false, lastAction: string | null = null) => ({ team, picked, lastAction });

describe("reading alliances", () => {
  it("reads team numbers in the shapes the sources use", () => {
    expect(teamNumberOf("254")).toBe(254);
    expect(teamNumberOf("frc1678")).toBe(1678);
    expect(teamNumberOf("9999B")).toBe(9999);
    expect(teamNumberOf(686)).toBe(686);
    expect(teamNumberOf(null)).toBeNull();
    expect(teamNumberOf("")).toBeNull();
    expect(teamNumberOf("TBD")).toBeNull();
  });

  it("reads Nexus's partial 2-D list, keeping seed order", () => {
    const body = [["254", "1678", null], ["118", null], null, ["2056"]];
    expect(fromNexus(body)).toEqual([[254, 1678], [118], [], [2056]]);
    expect(fromNexus({ alliances: body })).toEqual([[254, 1678], [118], [], [2056]]);
  });

  it("is null when Nexus has nothing yet", () => {
    expect(fromNexus(null)).toBeNull();
    expect(fromNexus([])).toBeNull();
    expect(fromNexus([null, [null, null]])).toBeNull();
    expect(fromNexus({ error: "nope" })).toBeNull();
  });

  it("reads TBA's picks and ignores declines and backups", () => {
    const body = [
      { name: "Alliance 1", picks: ["frc254", "frc1678", "frc118"], declines: ["frc971"], backup: { in: "frc4", out: "frc118" } },
      { name: "Alliance 2", picks: ["frc2056"] },
    ];
    expect(fromTba(body)).toEqual([[254, 1678, 118], [2056]]);
    expect(fromTba(null)).toBeNull();
    expect(fromTba([{ picks: [] }])).toBeNull();
  });

  it("drops a team listed twice (a source mid-update)", () => {
    expect(fromNexus([["254", "1678"], ["1678", "118"]])).toEqual([[254, 1678], [118]]);
  });

  it("prefers Nexus when it has data, else TBA", () => {
    expect(pickSource([[254]], [[1]])).toEqual({ source: "nexus", alliances: [[254]] });
    expect(pickSource(null, [[1]])).toEqual({ source: "tba", alliances: [[1]] });
    expect(pickSource([[]], [[1]])).toEqual({ source: "tba", alliances: [[1]] });
    expect(pickSource(null, null)).toBeNull();
  });
});

describe("planCrossOffs", () => {
  it("crosses off every team on an alliance, with who picked them", () => {
    const plan = planCrossOffs([[254, 1678], [118]], [row(254), row(1678), row(118), row(686)], []);
    expect(plan.cross).toEqual([
      { team: 254, alliance: 1, slot: 0, lastAction: "Crossed off: captain of alliance 1" },
      { team: 1678, alliance: 1, slot: 1, lastAction: "Crossed off: picked by alliance 1" },
      { team: 118, alliance: 2, slot: 0, lastAction: "Crossed off: captain of alliance 2" },
    ]);
    expect(plan.handled).toEqual([118, 254, 1678]);
  });

  it("crosses off a team with no pick list row yet", () => {
    expect(planCrossOffs([[], [], [3]], [], []).cross).toEqual([
      { team: 3, alliance: 3, slot: 0, lastAction: crossOffText({ alliance: 3, slot: 0 }) },
    ]);
  });

  it("does each team once: a team someone un-crossed stays put", () => {
    const first = planCrossOffs([[254, 1678]], [row(254), row(1678)], []);
    expect(first.cross.map((c) => c.team)).toEqual([254, 1678]);
    // Someone puts 1678 back. The next poll sees the same alliances.
    const second = planCrossOffs([[254, 1678], [118]], [row(254, true), row(1678, false, "unpicked"), row(118)], first.handled);
    expect(second.cross.map((c) => c.team)).toEqual([118]);
    expect(second.handled).toEqual([118, 254, 1678]);
  });

  it("leaves alone a team someone restored on another phone", () => {
    const plan = planCrossOffs([[254, 1678]], [row(254), row(1678, false, RESTORED)], []);
    expect(plan.cross.map((c) => c.team)).toEqual([254]);
    expect(plan.handled).toEqual([254, 1678]);
  });

  it("counts a team that's already crossed off as dealt with", () => {
    const plan = planCrossOffs([[254]], [row(254, true, "picked")], []);
    expect(plan.cross).toEqual([]);
    expect(plan.handled).toEqual([254]);
    // Un-crossed later: not crossed again.
    expect(planCrossOffs([[254]], [row(254, false, "unpicked")], plan.handled).cross).toEqual([]);
  });

  it("ignores deleted rows", () => {
    const plan = planCrossOffs([[254]], [{ ...row(254, true), deletedAt: 1 }], []);
    expect(plan.cross.map((c) => c.team)).toEqual([254]);
  });

  it("does nothing new when nothing changed", () => {
    const first = planCrossOffs([[254, 1678]], [], []);
    const again = planCrossOffs([[254, 1678]], [row(254, true), row(1678, true)], first.handled);
    expect(again.cross).toEqual([]);
    expect(again.handled).toEqual(first.handled);
  });
});

describe("when to follow", () => {
  const match = (comp_level: string, played: boolean) => ({
    comp_level,
    actual_time: played ? 1 : null,
    alliances: { red: { score: played ? 10 : -1 } },
  });

  it("knows when playoffs have started", () => {
    expect(playoffsStarted([match("qm", true), match("sf", false)])).toBe(false);
    expect(playoffsStarted([match("qm", true), match("sf", true)])).toBe(true);
  });

  it("follows before playoffs, or while alliances are out", () => {
    expect(shouldFollow(null, false)).toBe(true);
    expect(shouldFollow(null, true)).toBe(false);
    expect(shouldFollow([[254]], true)).toBe(true);
  });
});

describe("demoSelection", () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const byEpa = Array.from({ length: 30 }, (_, i) => 30 - i);

  it("reveals captain then pick, one move at a time", () => {
    expect(demoSelection(seeds, byEpa, 0)).toEqual([[], [], [], [], [], [], [], []]);
    expect(demoSelection(seeds, byEpa, 1)[0]).toEqual([1]);
    expect(demoSelection(seeds, byEpa, 3).slice(0, 2)).toEqual([[1, 30], [2]]);
  });

  it("fills 8 alliances of 3 with no team twice", () => {
    const all = demoSelection(seeds, byEpa, DEMO_SELECTION_MOVES);
    expect(all.every((a) => a.length === 3)).toBe(true);
    expect(new Set(all.flat()).size).toBe(24);
    // Round 2 goes back up: alliance 8 picks first.
    expect(all[7][2]).toBe(byEpa.filter((t) => t > 8)[8]);
  });
});
