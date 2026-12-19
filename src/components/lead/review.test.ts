import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import type { Note, Tap } from "@/lib/model";
import { eventStats } from "@/lib/stats";
import { correction, report, s, tbaMatch } from "@/lib/stats/test-helpers";
import { fmtValue, reviewed, reviewKey, reviewItems } from "./review";

const teleFuel = (n: number): Tap[] => Array.from({ length: n }, (_, i) => ({ t: s(40) + i, c: "F1" }));
const lvl = (n: 1 | 2 | 3): Tap => ({ t: s(150), c: `E${n}` });

function bd(end: string[]) {
  return {
    autoTowerRobot1: "None",
    autoTowerRobot2: "None",
    autoTowerRobot3: "None",
    endGameTowerRobot1: end[0],
    endGameTowerRobot2: end[1],
    endGameTowerRobot3: end[2],
  };
}

const note = (reportId: string, extra: Partial<Note> = {}): Note => ({
  id: `n-${reportId}`,
  updatedAt: 1,
  deletedAt: null,
  eventKey: "2026mdbob",
  kind: "mistake",
  team: null,
  matchKey: null,
  reportId,
  body: "Wrong robot, sorry",
  authorId: "ana",
  authorName: "Ana",
  resolvedAt: null,
  createdAt: 1,
  ...extra,
});

describe("reviewItems", () => {
  const q1 = tbaMatch("qm1", [1, 2, 3], [4, 5, 6], { red: bd(["Level2", "None", "None"]), blue: bd(["None", "None", "None"]) });
  const q2 = tbaMatch("qm2", [1, 2, 3], [4, 5, 6], { red: bd(["None", "None", "None"]), blue: bd(["None", "None", "None"]) });
  const fine = report({ team: 2, match: "qm1", scout: "ana" });
  const tbaOff = report({ team: 1, match: "qm1", scout: "ben", taps: [lvl(1)] });
  const wrongTeam = report({ team: 99, match: "qm1", scout: "cat" });
  const twinA = report({ team: 4, match: "qm2", scout: "ana", taps: teleFuel(10) });
  const twinB = report({ team: 4, match: "qm2", scout: "dan", taps: teleFuel(30) });
  const noted = report({ team: 5, match: "qm2", scout: "eve" });
  const corrected = report({ team: 6, match: "qm2", scout: "eve" });
  const reports = [fine, tbaOff, wrongTeam, twinA, twinB, noted, corrected];
  const notes = [note(noted.id), note(corrected.id), note(fine.id, { resolvedAt: 5 })];
  const corrections = [correction({ targetId: corrected.id, kind: "flag", note: "Check video" })];

  const stats = eventStats({ game: rebuilt, reports, corrections, pit: [], bundle: { matches: [q1, q2] } as never });
  const items = reviewItems({ game: rebuilt, reports: stats.reports, teams: stats.teams, tba: stats.tba, notes });
  const of = (id: string) => items.find((i) => i.report.id === id);

  it("explains each problem in plain words", () => {
    expect(of(wrongTeam.id)!.reasons[0]).toEqual({ kind: "wrong-team", text: "TBA doesn't have 99 in Q1" });
    expect(of(tbaOff.id)!.reasons.map((r) => r.text)).toContain("End game climb: TBA says 2, scout saw 1");
    expect(of(twinA.id)!.reasons[0].kind).toBe("disagree");
    expect(of(twinA.id)!.reasons[0].text).toMatch(/^Scouts disagree on .*Teleop fuel/);
    expect(of(twinB.id)!.reasons[0].kind).toBe("disagree");
    expect(of(noted.id)!.reasons[0]).toEqual({ kind: "mistake", text: "Ana: Wrong robot, sorry" });
  });

  it("keeps open requests visible and reopens changed findings after sign-off", () => {
    const item = of(corrected.id)!;
    const mismatch = of(tbaOff.id)!;
    const seen = new Set([reviewKey(item.report,item.reasons),reviewKey(mismatch.report,mismatch.reasons)]);
    expect(reviewed(item,seen)).toBe(false);
    expect(reviewed(mismatch,seen)).toBe(true);
    expect(reviewed({...mismatch,reasons:[{kind:"replay",text:"New finding"}]},seen)).toBe(false);
  });

  it("leaves out reports with nothing wrong and resolved notes", () => {
    expect(of(fine.id)).toBeUndefined();
  });

  it("puts the worst first and corrected reports last", () => {
    expect(items[0].report.id).toBe(wrongTeam.id);
    expect(items.at(-1)!.report.id).toBe(corrected.id);
    expect(items.at(-1)!.corrected).toBe(true);
  });
});

describe("fmtValue", () => {
  it("reads like words", () => {
    expect(fmtValue(true)).toBe("yes");
    expect(fmtValue(false)).toBe("no");
    expect(fmtValue(2.345)).toBe("2.3");
    expect(fmtValue(null)).toBe("nothing");
  });
});
