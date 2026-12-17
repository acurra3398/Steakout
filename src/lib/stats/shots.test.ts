import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import { locatedTaps } from "./shots";

const report = (id: string, taps: { t: number; c: string; x?: number; y?: number; u?: 1 }[], noShow = false) => ({
  id,
  matchKey: `2026demo_qm${id}`,
  taps,
  noShow,
});

describe("locatedTaps", () => {
  it("keeps shooting spots tapped on the field, with their phase", () => {
    const shots = locatedTaps(rebuilt, [
      report("1", [
        { t: 500, c: "SP", x: 100, y: 400 },
        { t: 505, c: "F5" },
        { t: 100, c: "SP", x: 120, y: 500 },
        { t: 600, c: "FM" },
        { t: 800, c: "E1" },
        { t: 950, c: "SP", x: 1, y: 1, u: 1 },
      ]),
    ]);
    expect(shots.map((s) => [s.code, s.tone, s.value, s.auto, s.tap, s.x])).toEqual([
      ["SP", "score", 1, true, 2, 120],
      ["SP", "score", 1, false, 0, 100],
    ]);
  });

  it("skips no-shows and keeps report order", () => {
    const shots = locatedTaps(rebuilt, [
      report("2", [{ t: 400, c: "SP", x: 1, y: 1 }]),
      report("3", [{ t: 400, c: "SP", x: 1, y: 1 }], true),
      report("4", [{ t: 100, c: "SP", x: 1, y: 1 }]),
    ]);
    expect(shots.map((s) => s.reportId)).toEqual(["2", "4"]);
  });
});
