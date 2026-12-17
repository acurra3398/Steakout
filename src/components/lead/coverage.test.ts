import { describe, expect, it } from "vitest";
import type { Station } from "@/game/types";
import type { TbaMatch } from "@/lib/tba/types";
import { coverage, type CoverageReport } from "./coverage";

function match(n: number, red: number[], blue: number[]): TbaMatch {
  return {
    key: `2026x_qm${n}`,
    comp_level: "qm",
    set_number: 1,
    match_number: n,
    event_key: "2026x",
    alliances: { red: { score: 10, team_keys: red.map((t) => `frc${t}`) }, blue: { score: 12, team_keys: blue.map((t) => `frc${t}`) } },
    winning_alliance: "blue",
    time: null,
    predicted_time: null,
    actual_time: 1,
    score_breakdown: null,
    videos: [],
  };
}

let n = 0;
const rep = (matchKey: string, team: number, station: Station, scoutId: string, extra: Partial<CoverageReport> = {}): CoverageReport => ({
  id: `r${++n}`,
  matchKey,
  team,
  station,
  scoutId,
  scoutName: scoutId,
  noShow: false,
  discarded: false,
  ...extra,
});

const m1 = match(1, [1, 2, 3], [4, 5, 6]);
const m2 = match(2, [7, 8, 9], [10, 11, 12]);

describe("coverage", () => {
  it("sorts each robot into reported, doubled, no-show and missing", () => {
    const c = coverage(
      [m1],
      [
        rep(m1.key, 1, "red1", "a"),
        rep(m1.key, 2, "red2", "b"),
        rep(m1.key, 2, "red2", "c"),
        rep(m1.key, 3, "red3", "d", { noShow: true }),
        rep(m1.key, 4, "blue1", "e", { discarded: true }),
      ],
      [],
    );
    expect(c.rows[0].cells.map((x) => x.state)).toEqual(["reported", "doubled", "no-show", "missing", "missing", "missing"]);
    expect(c.rows[0].cells[3].discarded.map((r) => r.scoutId)).toEqual(["e"]);
    expect(c.totals).toEqual({ robots: 6, covered: 3, missing: 3, doubled: 1, noShow: 1 });
  });

  it("places a report by its team, even when the scout picked the wrong station", () => {
    const c = coverage([m1], [rep(m1.key, 5, "red1", "a")], []);
    expect(c.rows[0].cells.find((x) => x.station === "blue2")!.state).toBe("reported");
    expect(c.rows[0].cells.find((x) => x.station === "red1")!.state).toBe("missing");
  });

  it("falls back to the scout's station when the team isn't in the match", () => {
    const c = coverage([m1], [rep(m1.key, 999, "blue3", "a")], []);
    expect(c.rows[0].cells.find((x) => x.station === "blue3")!.state).toBe("reported");
  });

  it("lists who was assigned and who turned in nothing", () => {
    const c = coverage(
      [m1, m2],
      [rep(m1.key, 1, "red1", "a"), rep(m1.key, 6, "blue3", "b", { discarded: true })],
      [
        { matchKey: m1.key, station: "red1", scoutId: "a" },
        { matchKey: m1.key, station: "red2", scoutId: "b" },
        { matchKey: m1.key, station: "red3", scoutId: "c" },
        { matchKey: m2.key, station: "red3", scoutId: "c" },
        { matchKey: m2.key, station: "blue1", scoutId: "d", deletedAt: 9 },
      ],
    );
    const red2 = c.rows[0].cells[1];
    expect(red2.assigned).toEqual(["b"]);
    // b turned in a report for this match (even a thrown-out one), so it isn't a miss.
    expect(red2.missedBy).toEqual([]);
    expect(c.rows[0].cells[2].missedBy).toEqual(["c"]);
    expect(c.missed.get("c")).toEqual([m1.key, m2.key]);
    expect(c.missed.has("d")).toBe(false);
    expect(c.rows[1].cells[3].assigned).toEqual([]);
  });
});
