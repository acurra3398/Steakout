import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import type { AllianceCheckResult, RobotCheckResult, TeamTbaChecks } from "./tba-checks";
import type { Agreement, MetricSummary, TeamStats } from "./team";
import { combineTrust, metricTrust, samplePart } from "./trust";
import { mk } from "./test-helpers";

/** Just the parts of TeamStats that trust reads. */
function fakeStats({ n = 8, agreement = null, flaggedMatches = [] as string[] }: { n?: number; agreement?: Agreement | null; flaggedMatches?: string[] }) {
  const metrics = Object.fromEntries(rebuilt.metrics.map((m) => [m.id, { n, agreement } as unknown as MetricSummary]));
  const flags = flaggedMatches.map((q, i) => ({ matchKey: mk(q), reportId: `r${i}`, note: null, byName: "Lead" }));
  return { team: 1, metrics, flags } as unknown as TeamStats;
}

const robotChecks = (metric: string, agreed: number, total: number) =>
  Array.from({ length: total }, (_, i) => ({ metric, agree: i < agreed }) as RobotCheckResult);
const allianceChecks = (metric: string, label: string, off: number, total: number) =>
  Array.from({ length: total }, (_, i) => ({ metric, label, ok: i >= off }) as AllianceCheckResult);

describe("sample size", () => {
  it.each([
    [0, "red", "No matches yet"],
    [1, "red", "Only 1 match"],
    [2, "red", "Only 2 matches"],
    [3, "yellow", "Only 3 matches"],
    [5, "yellow", "Only 5 matches"],
    [6, "green", "6 matches"],
    [12, "green", "12 matches"],
  ])("%i matches → %s", (n, level, reason) => {
    expect(samplePart(n)).toEqual({ kind: "sample", level, reason });
    expect(metricTrust(fakeStats({ n }), rebuilt).teleopFuel.level).toBe(level);
  });
});

describe("scout agreement", () => {
  it.each([
    [5, 9, "red"], // 56%
    [3, 5, "yellow"], // exactly 60%
    [3, 4, "yellow"], // 75%
    [16, 20, "yellow"], // 80%
    [17, 20, "green"], // exactly 85%
    [4, 4, "green"],
  ])("%i of %i → %s", (agreed, compared, level) => {
    const t = metricTrust(fakeStats({ agreement: { agreed, compared } }), rebuilt).teleopFuel;
    const part = t.parts.find((p) => p.kind === "scouts")!;
    expect(part).toEqual({ kind: "scouts", level, reason: `Scouts agreed ${agreed} of ${compared} times` });
    expect(t.level).toBe(level);
  });

  it("has no part when the robot was never double-scouted", () => {
    const t = metricTrust(fakeStats({}), rebuilt).teleopFuel;
    expect(t.parts.map((p) => p.kind)).toEqual(["sample"]);
    expect(t).toEqual({ level: "green", reasons: ["8 matches"], parts: [samplePart(8)] });
  });
});

describe("TBA agreement", () => {
  it.each([
    [6, 6, "green"],
    [5, 6, "yellow"],
    [3, 5, "yellow"],
    [2, 4, "red"],
  ])("robot checks %i of %i → %s", (agreed, total, level) => {
    const tba: TeamTbaChecks = { robot: robotChecks("climbLevel", agreed, total), alliance: [] };
    const t = metricTrust(fakeStats({}), rebuilt, tba);
    expect(t.climbLevel.parts.find((p) => p.kind === "tba")).toEqual({ kind: "tba", level, reason: `Matches TBA ${agreed} of ${total}` });
    // Only the checked metric gets a TBA part.
    expect(t.teleopFuel.parts.some((p) => p.kind === "tba")).toBe(false);
  });

  it.each([
    [0, 7, "green", "Alliance auto fuel totals match TBA in 7 of 7 matches"],
    [1, 7, "yellow", "Alliance auto fuel totals off in 1 of 7 matches"],
    [2, 7, "yellow", "Alliance auto fuel totals off in 2 of 7 matches"],
    [3, 7, "red", "Alliance auto fuel totals off in 3 of 7 matches"],
    [1, 1, "red", "Alliance auto fuel totals off in 1 of 1 match"],
  ])("alliance totals off %i of %i → %s", (off, total, level, reason) => {
    const tba: TeamTbaChecks = { robot: [], alliance: allianceChecks("autoFuel", "Auto fuel", off, total) };
    const t = metricTrust(fakeStats({}), rebuilt, tba).autoFuel;
    expect(t.parts.find((p) => p.kind === "alliance")).toEqual({ kind: "alliance", level, reason });
    expect(t.level).toBe(level);
  });
});

describe("flags", () => {
  it("caps an otherwise green metric at yellow", () => {
    const t = metricTrust(fakeStats({ flaggedMatches: ["qm3"] }), rebuilt).teleopFuel;
    expect(t.level).toBe("yellow");
    expect(t.reasons).toEqual(["Head scout flagged 1 match"]);
  });

  it("counts matches, not reports", () => {
    const t = metricTrust(fakeStats({ flaggedMatches: ["qm3", "qm3", "qm5"] }), rebuilt).teleopFuel;
    expect(t.parts.find((p) => p.kind === "flags")!.reason).toBe("Head scout flagged 2 matches");
  });

  it("doesn't lift a red level", () => {
    const t = metricTrust(fakeStats({ n: 2, flaggedMatches: ["qm1"] }), rebuilt).teleopFuel;
    expect(t.level).toBe("red");
    expect(t.reasons).toEqual(["Only 2 matches", "Head scout flagged 1 match"]);
  });
});

describe("combining", () => {
  it("takes the worst part, lists non-green reasons worst first, and keeps every part", () => {
    const tba: TeamTbaChecks = { robot: robotChecks("climbLevel", 2, 4), alliance: [] };
    const t = metricTrust(fakeStats({ n: 4, agreement: { agreed: 9, compared: 10 } }), rebuilt, tba).climbLevel;
    expect(t.level).toBe("red");
    expect(t.reasons).toEqual(["Matches TBA 2 of 4", "Only 4 matches"]);
    expect(t.parts.map((p) => [p.kind, p.level])).toEqual([
      ["sample", "yellow"],
      ["scouts", "green"],
      ["tba", "red"],
    ]);
  });

  it("is green with every reason when every part is green", () => {
    const t = combineTrust([samplePart(9), { kind: "tba", level: "green", reason: "Matches TBA 6 of 6" }]);
    expect(t).toMatchObject({ level: "green", reasons: ["9 matches", "Matches TBA 6 of 6"] });
  });
});
