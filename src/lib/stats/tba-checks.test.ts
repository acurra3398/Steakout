import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import type { Tap } from "@/lib/model";
import { applyCorrections } from "./corrections";
import { sameValue, tbaChecks } from "./tba-checks";
import { teamStats } from "./team";
import { correction, expectRealEvidence, mk, report, s, tbaMatch } from "./test-helpers";

/** Auto fuel (one +1 tap per fuel at 2 s, 2.1 s...). */
const autoFuel = (n: number): Tap[] => Array.from({ length: n }, (_, i) => ({ t: s(2) + i, c: "F1" }));
/** Teleop fuel (one +1 tap per fuel from 40 s). */
const teleFuel = (n: number): Tap[] => Array.from({ length: n }, (_, i) => ({ t: s(40) + i, c: "F1" }));
const ac: Tap = { t: s(15), c: "AC" };
const lvl = (n: 1 | 2 | 3): Tap => ({ t: s(150), c: `E${n}` });

function breakdown(auto: string[], end: string[], hub: { autoCount: number; teleopCount: number }) {
  return {
    autoTowerRobot1: auto[0],
    autoTowerRobot2: auto[1],
    autoTowerRobot3: auto[2],
    endGameTowerRobot1: end[0],
    endGameTowerRobot2: end[1],
    endGameTowerRobot3: end[2],
    hubScore: { ...hub, totalCount: hub.autoCount + hub.teleopCount },
  };
}

describe("tbaChecks", () => {
  const RED = [254, 686, 1114];
  const BLUE = [33, 67, 118];
  const q1 = tbaMatch("qm1", RED, BLUE, {
    red: breakdown(["Level1", "None", "None"], ["Level3", "Level1", "None"], { autoCount: 20, teleopCount: 100 }),
    blue: breakdown(["None", "None", "Level1"], ["Level2", "None", "Level3"], { autoCount: 12, teleopCount: 40 }),
  });
  const q2 = tbaMatch("qm2", RED, BLUE, null); // not played yet

  const r254 = report({ team: 254, match: "qm1", scout: "ana", taps: [...autoFuel(8), ac, ...teleFuel(30), lvl(3)] });
  const r686b = report({ team: 686, match: "qm1", scout: "ben", taps: [...autoFuel(6), ...teleFuel(20), lvl(2)] });
  const r686c = report({ team: 686, match: "qm1", scout: "cat", taps: [...autoFuel(6), ...teleFuel(22), lvl(1)] });
  const r1114 = report({ team: 1114, match: "qm1", scout: "dan", taps: [...autoFuel(5), ...teleFuel(10)] });
  const r33 = report({ team: 33, match: "qm1", scout: "eve", taps: [lvl(2)] });
  const r67 = report({ team: 67, match: "qm1", scout: "eve", taps: [ac] });
  const r9999 = report({ team: 9999, match: "qm1", scout: "fay" });
  const r254q2 = report({ team: 254, match: "qm2", scout: "ana", taps: [ac, lvl(3)] });

  const eff = applyCorrections([r254, r686b, r686c, r1114, r33, r67, r9999, r254q2], []);
  const teams = teamStats(rebuilt, eff, { matches: [q1, q2] });
  const out = tbaChecks(rebuilt, teams, [q1, q2]);
  const robot = (team: number, metric: string) => out.robot.find((c) => c.team === team && c.metric === metric)!;

  it("finds each robot by its place in team_keys and compares per-robot data", () => {
    expect(robot(254, "climbLevel")).toMatchObject({ color: "red", robot: 1, official: 3, scouted: 3, agree: true, label: "End game climb" });
    expect(robot(254, "autoClimb")).toMatchObject({ robot: 1, official: true, scouted: true, agree: true });
    expect(robot(1114, "climbLevel")).toMatchObject({ robot: 3, official: 0, scouted: 0, agree: true });
    expect(robot(33, "climbLevel")).toMatchObject({ color: "blue", robot: 1, official: 2, agree: true });
    expect(robot(67, "autoClimb")).toMatchObject({ color: "blue", robot: 2, official: false, scouted: true, agree: false });
  });

  it("checks each scout on a double-scouted robot on their own", () => {
    const c = robot(686, "climbLevel");
    expect(c.official).toBe(1);
    expect(c.scouted).toBe(2); // combined: the highest a scout saw
    expect(c.agree).toBe(false);
    expect(c.reports.map((r) => [r.scoutId, r.scouted, r.agree])).toEqual([
      ["ben", 2, false],
      ["cat", 1, true],
    ]);
  });

  it("skips matches without a score breakdown", () => {
    expect(out.robot.filter((c) => c.matchKey === mk("qm2"))).toEqual([]);
    expect(out.alliance.filter((c) => c.matchKey === mk("qm2"))).toEqual([]);
    expect(out.robot).toHaveLength(10); // 5 scouted robots in qm1 (not 9999) × 2 checks
  });

  it("checks alliance totals only when all three robots were scouted", () => {
    expect(out.alliance.every((c) => c.color === "red")).toBe(true);
    const auto = out.alliance.find((c) => c.metric === "autoFuel")!;
    expect(auto).toMatchObject({ official: 20, scouted: 19, allowed: 5, ok: true, label: "Auto fuel" });
    expect(auto.teams.map((t) => [t.team, t.value])).toEqual([
      [254, 8],
      [686, 6],
      [1114, 5],
    ]);
    expectRealEvidence(auto.evidence, eff);
    const tele = out.alliance.find((c) => c.metric === "teleopFuel")!;
    expect(tele).toMatchObject({ official: 100, scouted: 30 + 21 + 10, ok: false });
  });

  it("marks every report on an alliance that is off, since we can't tell which robot is wrong", () => {
    const marked = [...out.allianceOff.keys()].sort();
    expect(marked).toEqual([r254.id, r686b.id, r686c.id, r1114.id].sort());
    expect(out.allianceOff.get(r686c.id)!.map((c) => c.metric)).toEqual(["teleopFuel"]);
    expect(out.allianceOff.has(r33.id)).toBe(false);
  });

  it("groups checks by team", () => {
    expect(out.byTeam.get(686)!.robot.map((c) => c.metric).sort()).toEqual(["autoClimb", "climbLevel"]);
    expect(out.byTeam.get(686)!.alliance).toHaveLength(2);
    expect(out.byTeam.get(33)!.alliance).toHaveLength(0);
  });

  it("scores each scout against TBA", () => {
    const acc = Object.fromEntries(out.scoutAccuracy.map((a) => [a.scoutId, a]));
    expect(Object.keys(acc)).toEqual(["ana", "ben", "cat", "dan", "eve"]);
    expect(acc.ana).toMatchObject({ checks: 2, agreed: 2, rate: 1, allianceChecks: 2, allianceOff: 1 });
    expect(acc.ben).toMatchObject({ checks: 2, agreed: 1, rate: 0.5 });
    expect(acc.cat).toMatchObject({ checks: 2, agreed: 2 });
    expect(acc.eve).toMatchObject({ checks: 4, agreed: 3, rate: 0.75, allianceChecks: 0, allianceOff: 0 });
  });

  it("lists scouted robots TBA doesn't have in that match", () => {
    expect(out.notInMatch).toEqual([{ matchKey: mk("qm1"), team: 9999, reportIds: [r9999.id] }]);
  });
});

describe("tbaChecks edge cases", () => {
  const trio = [1, 2, 3];
  const scout = (team: number, auto: number, extra: Partial<Parameters<typeof report>[0]> = {}) =>
    report({ team, match: "qm5", taps: autoFuel(auto), ...extra });

  const run = (reports: ReturnType<typeof report>[], red: Record<string, unknown>) => {
    const m = tbaMatch("qm5", trio, [4, 5, 6], { red, blue: {} });
    return tbaChecks(rebuilt, teamStats(rebuilt, applyCorrections(reports, [])), [m]);
  };

  it("is inclusive at the tolerance edge", () => {
    const red = { hubScore: { autoCount: 20, teleopCount: 0 } };
    const at = run([scout(1, 10), scout(2, 10), scout(3, 5)], red); // 25 vs 20: off by exactly 5
    expect(at.alliance.find((c) => c.metric === "autoFuel")!.ok).toBe(true);
    const over = run([scout(1, 10), scout(2, 10), scout(3, 6)], red);
    expect(over.alliance.find((c) => c.metric === "autoFuel")!.ok).toBe(false);
  });

  it("counts a no-show robot as 0 in the alliance total and skips it in robot checks", () => {
    const out = run([scout(1, 10), scout(2, 10), scout(3, 0, { noShow: true })], {
      hubScore: { autoCount: 20, teleopCount: 0 },
      endGameTowerRobot3: "None",
      autoTowerRobot3: "None",
    });
    expect(out.alliance.find((c) => c.metric === "autoFuel")).toMatchObject({ scouted: 20, ok: true });
    expect(out.robot.filter((c) => c.team === 3)).toEqual([]);
  });

  it("skips checks when TBA's breakdown is missing the field", () => {
    const out = run([scout(1, 1), scout(2, 1), scout(3, 1)], {});
    expect(out.robot).toEqual([]);
    expect(out.alliance).toEqual([]);
  });

  it("ignores discarded reports, so a discarded robot means the alliance isn't fully scouted", () => {
    const reports = [scout(1, 10), scout(2, 10), scout(3, 10)];
    const m = tbaMatch("qm5", trio, [4, 5, 6], { red: { hubScore: { autoCount: 30, teleopCount: 0 } }, blue: {} });
    const eff = applyCorrections(reports, [correction({ targetId: reports[2].id, kind: "discard" })]);
    expect(tbaChecks(rebuilt, teamStats(rebuilt, eff), [m]).alliance).toEqual([]);
  });
});

describe("sameValue", () => {
  it("compares like with like, and numbers against yes/no as more than 0", () => {
    expect(sameValue(2, 2)).toBe(true);
    expect(sameValue(2, 3)).toBe(false);
    expect(sameValue(true, true)).toBe(true);
    expect(sameValue(false, true)).toBe(false);
    expect(sameValue(true, 1)).toBe(true);
    expect(sameValue(false, 0)).toBe(true);
    expect(sameValue(0, true)).toBe(false);
  });
});
