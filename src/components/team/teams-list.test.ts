import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import { applyCorrections, teamStats } from "@/lib/stats";
import { report, s } from "@/lib/stats/test-helpers";
import type { EventBundle } from "@/lib/tba/types";
import { searchRows, sortOptions, sortRows, sortText, sortTrust, teamRows, type SortOption } from "./teams-list";

const stats = teamStats(
  rebuilt,
  applyCorrections(
    [
      report({ team: 254, match: "qm1", taps: [[s(3), "F5"]] }),
      report({ team: 118, match: "qm1", taps: [[s(3), "F1"]] }),
    ],
    [],
  ),
);

const bundle = {
  teams: [
    { key: "frc254", team_number: 254, nickname: "Cheesy Poofs" },
    { key: "frc118", team_number: 118, nickname: "Robonauts" },
    { key: "frc1678", team_number: 1678, nickname: "Citrus Circuits" },
  ],
  rankings: [
    { rank: 2, team_key: "frc254" },
    { rank: 1, team_key: "frc1678" },
  ],
  epa: { 254: { team: 254, total: 40, auto: null, teleop: null, endgame: null, source: "statbotics" } },
  oprs: { oprs: { frc254: 30, frc118: 50, frc1678: 10 }, dprs: {}, ccwms: {} },
} as unknown as EventBundle;

const rows = teamRows(bundle, stats);
const opt = (key: string) => sortOptions(rebuilt).find((o) => o.key === key) as SortOption;

describe("sortOptions", () => {
  it("offers rank, EPA, OPR, the headline metrics and the number", () => {
    const keys = sortOptions(rebuilt).map((o) => o.key);
    expect(keys.slice(0, 3)).toEqual(["rank", "epa", "opr"]);
    expect(keys).toContain("m:autoFuel");
    expect(keys).not.toContain("m:passes");
    expect(opt("m:breakdown").ascending).toBe(true);
  });
});

describe("sortRows", () => {
  it("puts the best first and teams with no value last", () => {
    expect(sortRows(rows, opt("rank")).map((r) => r.team)).toEqual([1678, 254, 118]);
    expect(sortRows(rows, opt("epa")).map((r) => r.team)).toEqual([254, 118, 1678]);
    expect(sortRows(rows, opt("opr")).map((r) => r.team)).toEqual([118, 254, 1678]);
    expect(sortRows(rows, opt("m:autoFuel")).map((r) => r.team)).toEqual([254, 118, 1678]);
  });
  it("reverses, still keeping blanks last", () => {
    expect(sortRows(rows, opt("rank"), true).map((r) => r.team)).toEqual([254, 1678, 118]);
  });
});

describe("sortText and sortTrust", () => {
  it("formats the sorted value", () => {
    const r254 = rows.find((r) => r.team === 254)!;
    expect(sortText(r254, "m:autoFuel")).toBe("5");
    expect(sortText(r254, "m:endgame")).toBe("0 of 1");
    expect(sortText(r254, "rank")).toBe("2");
    expect(sortText(rows.find((r) => r.team === 118)!, "epa")).toBe("–");
    expect(sortTrust(r254, "m:autoFuel")?.level).toBe("red");
    expect(sortTrust(r254, "epa")).toBeNull();
  });
});

describe("searchRows", () => {
  it("matches the start of the number or part of the name", () => {
    expect(searchRows(rows, "25").map((r) => r.team)).toEqual([254]);
    expect(searchRows(rows, "circ").map((r) => r.team)).toEqual([1678]);
    expect(searchRows(rows, "  ")).toHaveLength(3);
  });
});
