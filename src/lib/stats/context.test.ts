import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import type { GameConfig } from "@/game/types";
import { buildContext, computeMetrics, phaseOf } from "./context";
import { expectRealEvidence, report, s } from "./test-helpers";

describe("phaseOf", () => {
  it.each([
    [0, "auto"],
    [s(19.9), "auto"],
    [s(20), "transition"],
    [s(32.9), "transition"],
    [s(33), "shift1"],
    [s(132.9), "shift4"],
    [s(133), "endgame"],
    [s(162.9), "endgame"],
    // At or after the last phase's end: still the last phase.
    [s(163), "endgame"],
    [s(500), "endgame"],
  ])("%i tenths is %s", (t, phase) => {
    expect(phaseOf(rebuilt, t)).toBe(phase);
    expect(buildContext(report({ team: 1, match: "qm1" }), rebuilt).phaseOf(t)).toBe(phase);
  });
});

describe("buildContext taps", () => {
  it("drops undone taps, sorts by time, and keeps each tap's original index", () => {
    const r = report({
      team: 1,
      match: "qm1",
      taps: [
        [50, "F5"],
        [20, "F1"],
        [30, "F1", "undo"],
        [20, "FM"],
        { t: 10, c: "F1", x: 120, y: 400 },
      ],
    });
    const ctx = buildContext(r, rebuilt);
    expect(ctx.reportId).toBe(r.id);
    expect(ctx.taps).toEqual([
      { index: 4, t: 10, code: "F1", x: 120, y: 400 },
      { index: 1, t: 20, code: "F1" },
      { index: 3, t: 20, code: "FM" },
      { index: 0, t: 50, code: "F5" },
    ]);
  });
});

describe("count", () => {
  const r = report({
    team: 1,
    match: "qm1",
    taps: [
      [s(3), "F5"], // 0 auto
      [s(5), "F1"], // 1 auto
      [s(6), "F5", "undo"], // 2 undone
      [s(8), "FM"], // 3 auto miss
      [s(25), "FT"], // 4 transition
      [s(40), "F5"], // 5 shift1
      [s(41), "ZZ"], // 6 not a game action
      [s(140), "F1"], // 7 endgame
      [s(170), "F1"], // 8 after the end: endgame
    ],
  });
  const ctx = buildContext(r, rebuilt);

  it("sums values within phases, with every contributing tap as evidence", () => {
    const auto = ctx.count("fuel", ["auto"]);
    expect(auto.value).toBe(6);
    expect(auto.evidence).toEqual([
      { reportId: r.id, tap: 0, t: 30 },
      { reportId: r.id, tap: 1, t: 50 },
    ]);
    const tele = ctx.count("fuel", ["transition", "shift1", "shift2", "shift3", "shift4", "endgame"]);
    expect(tele.value).toBe(17);
    expect(tele.evidence.map((e) => e.tap)).toEqual([4, 5, 7, 8]);
    expectRealEvidence([...auto.evidence, ...tele.evidence], [r]);
  });

  it("counts every phase when none are given, and other counters separately", () => {
    expect(ctx.count("fuel").value).toBe(23);
    expect(ctx.count("miss").value).toBe(1);
    expect(ctx.count("pass")).toEqual({ value: 0, evidence: [] });
  });
});

describe("find", () => {
  it("filters by code and phase", () => {
    const r = report({
      team: 1,
      match: "qm1",
      taps: [
        [s(10), "AC"],
        [s(140), "E1"],
        [s(150), "E2"],
        [s(155), "E3", "undo"],
      ],
    });
    const ctx = buildContext(r, rebuilt);
    expect(ctx.find(["AC"], ["auto"])).toEqual([{ reportId: r.id, tap: 0, t: 100 }]);
    expect(ctx.find(["AC"], ["endgame"])).toEqual([]);
    expect(ctx.find(["E1", "E2", "E3"]).map((e) => e.tap)).toEqual([1, 2]);
  });

  it("counts only the taps that turn a toggle on", () => {
    const r = report({
      team: 1,
      match: "qm1",
      taps: [
        [s(40), "DF"], // on
        [s(50), "DF"], // off
        [s(60), "DF"], // on
        [s(70), "DF"], // off
        [s(80), "DF"], // on, never turned off
      ],
    });
    const ctx = buildContext(r, rebuilt);
    expect(ctx.find(["DF"]).map((e) => e.t)).toEqual([400, 600, 800]);
    // Shift 1 is 33–58 s, shift 2 is 58–83 s. The off taps never count.
    expect(ctx.find(["DF"], ["shift1"]).map((e) => e.t)).toEqual([400]);
    expect(ctx.find(["DF"], ["shift2"]).map((e) => e.t)).toEqual([600, 800]);
  });

  it("re-pairs toggle taps after an undo", () => {
    const r = report({
      team: 1,
      match: "qm1",
      taps: [
        [s(40), "DF"], // on
        [s(45), "DF", "undo"], // scout undid the off
        [s(50), "DF"], // so this is the off
        [s(60), "DF"], // on
      ],
    });
    expect(buildContext(r, rebuilt).find(["DF"]).map((e) => e.tap)).toEqual([0, 3]);
  });

  it("tracks on/off separately per toggle code", () => {
    const game: GameConfig = {
      ...rebuilt,
      actions: [...rebuilt.actions, { code: "PN", label: "Pinned", kind: "toggle", group: "play", tone: "neutral" }],
    };
    const r = report({
      team: 1,
      match: "qm1",
      taps: [
        [s(40), "DF"], // DF on
        [s(41), "PN"], // PN on
        [s(42), "DF"], // DF off
        [s(43), "PN"], // PN off
        [s(44), "PN"], // PN on
      ],
    });
    const ctx = buildContext(r, game);
    expect(ctx.find(["DF", "PN"]).map((e) => e.tap)).toEqual([0, 1, 4]);
  });
});

describe("computeMetrics", () => {
  it("runs every REBUILT metric with real evidence", () => {
    const r = report({
      team: 1,
      match: "qm1",
      taps: [
        [s(2), "F5"],
        [s(4), "F5"],
        [s(15), "AC"],
        [s(40), "FT"],
        [s(60), "DF"],
        [s(70), "DF"],
        [s(90), "PS"],
        [s(100), "FM"],
        [s(110), "BD"],
        [s(112), "RC"],
        [s(150), "E2"],
      ],
    });
    const m = computeMetrics(r, rebuilt);
    expect(m.autoFuel.value).toBe(10);
    expect(m.teleopFuel.value).toBe(10);
    expect(m.passes.value).toBe(1);
    expect(m.misses.value).toBe(1);
    expect(m.autoScored.value).toBe(true);
    expect(m.autoClimb.value).toBe(true);
    expect(m.climbLevel.value).toBe(2);
    expect(m.endgame.value).toBe(true);
    expect(m.breakdown.value).toBe(true);
    expect(m.defense.value).toBe(true);
    expect(m.points.value).toBe(10 + 10 + 15 + 20);
    // Evidence comes back sorted by time even when the metric concatenates it.
    expect(m.autoScored.evidence.map((e) => e.t)).toEqual([20, 40, 150]);
    expect(m.points.evidence.map((e) => e.t)).toEqual([20, 40, 150, 400, 1500]);
    expect(m.defense.evidence.map((e) => e.t)).toEqual([600]);
    expectRealEvidence(Object.values(m).flatMap((x) => x.evidence), [r]);
  });

  it("ignores defense toggled during auto (the metric only looks at teleop)", () => {
    const r = report({ team: 1, match: "qm1", taps: [[s(5), "DF"]] });
    expect(computeMetrics(r, rebuilt).defense).toEqual({ value: false, evidence: [] });
  });

  it("gives every metric null on a no-show", () => {
    const r = report({ team: 1, match: "qm1", noShow: true, taps: [[s(5), "F5"]] });
    const m = computeMetrics(r, rebuilt);
    for (const def of rebuilt.metrics) expect(m[def.id]).toEqual({ value: null, evidence: [] });
  });

  it("turns a metric that throws or returns junk into null", () => {
    const game: GameConfig = {
      ...rebuilt,
      metrics: [
        { id: "boom", label: "Boom", summary: "average", compute: () => { throw new Error("bad config"); } },
        { id: "nan", label: "NaN", summary: "average", compute: () => ({ value: NaN, evidence: [] }) },
      ],
    };
    const m = computeMetrics(report({ team: 1, match: "qm1" }), game);
    expect(m.boom).toEqual({ value: null, evidence: [] });
    expect(m.nan).toEqual({ value: null, evidence: [] });
  });
});
