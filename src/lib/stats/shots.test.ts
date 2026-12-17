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
  it("keeps located shots, misses and passes with their phase", () => {
    const shots = locatedTaps(rebuilt, [
      report("1", [
        { t: 500, c: "F5", x: 100, y: 400 },
        { t: 100, c: "F1", x: 120, y: 500 },
        { t: 600, c: "FM", x: 150, y: 300 },
        { t: 700, c: "PS", x: 500, y: 300 },
        { t: 800, c: "E1" },
        { t: 900, c: "F1" },
        { t: 950, c: "F5", x: 1, y: 1, u: 1 },
      ]),
    ]);
    expect(shots.map((s) => [s.code, s.tone, s.value, s.auto, s.tap])).toEqual([
      ["F1", "score", 1, true, 1],
      ["F5", "score", 5, false, 0],
      ["FM", "miss", 1, false, 2],
      ["PS", "neutral", 1, false, 3],
    ]);
  });

  it("skips no-shows and keeps report order", () => {
    const shots = locatedTaps(rebuilt, [
      report("2", [{ t: 400, c: "F1", x: 1, y: 1 }]),
      report("3", [{ t: 400, c: "F1", x: 1, y: 1 }], true),
      report("4", [{ t: 100, c: "F1", x: 1, y: 1 }]),
    ]);
    expect(shots.map((s) => s.reportId)).toEqual(["2", "4"]);
  });
});
