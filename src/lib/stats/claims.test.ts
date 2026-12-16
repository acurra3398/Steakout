import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import type { Tap } from "@/lib/model";
import { claimSentence, claimsVsReality, latestPit } from "./claims";
import { applyCorrections } from "./corrections";
import { teamStats } from "./team";
import { expectRealEvidence, mk, pit, report, s } from "./test-helpers";

const autoFuel = (n: number): Tap[] => Array.from({ length: n }, (_, i) => ({ t: s(3) + i * 5, c: "F1" }));

describe("claimsVsReality", () => {
  const reports = [
    report({ team: 254, match: "qm1", taps: [...autoFuel(3), { t: s(150), c: "E3" }] }),
    report({ team: 254, match: "qm2", taps: [...autoFuel(5), { t: s(150), c: "E1" }] }),
    report({ team: 254, match: "qm3", taps: autoFuel(1) }),
    report({ team: 254, match: "qm4", taps: [] }),
    report({ team: 254, match: "qm5", noShow: true }),
    report({ team: 118, match: "qm1", taps: autoFuel(4) }),
  ];
  const eff = applyCorrections(reports, []);
  const teams = teamStats(rebuilt, eff);
  const pits = [
    pit(254, { autoFuelClaim: 10 }, { updatedAt: 1 }),
    pit(254, { autoFuelClaim: 3, autoClimbClaim: false, teleopFuelClaim: 0, climbClaim: "3", passClaim: true }, { updatedAt: 2 }),
    pit(254, { autoFuelClaim: 50 }, { updatedAt: 9, deletedAt: 10 }),
    pit(1678, { climbClaim: "3", autoFuelClaim: 8 }),
    pit(118, { autoFuelClaim: 4 }),
    pit(4414, { notes: "no claims" }),
  ];
  const out = claimsVsReality(rebuilt, pits, teams);

  it("uses the newest pit report that isn't deleted", () => {
    expect(latestPit(pits).get(254)!.fields.autoFuelClaim).toBe(3);
    expect(out.get(254)![0].pitReportId).toBe(pits[1].id);
  });

  it("checks only claims that were made, in config order", () => {
    expect(out.get(254)!.map((c) => c.claimId)).toEqual(["autoFuel", "climb", "pass"]);
    expect(out.get(4414)).toEqual([]);
  });

  it("writes the sentence", () => {
    const [fuel, climb, pass] = out.get(254)!;
    expect(fuel).toMatchObject({ text: "3-fuel auto", held: 2, total: 4 });
    expect(fuel.sentence).toBe("They said 3-fuel auto. We saw it work 2 of 4 times");
    expect(climb.sentence).toBe("They said Level 3 climb. We saw it work 1 of 4 times");
    expect(pass.sentence).toBe("They said Passes from midfield. We saw it work 0 of 4 times");
    expect(out.get(118)![0].sentence).toBe("They said 4-fuel auto. We saw it work 1 of 1 time");
  });

  it("says not scouted yet when there are no matches", () => {
    const [fuel, climb] = out.get(1678)!;
    expect(climb).toMatchObject({ claimId: "climb", held: 0, total: 0, matches: [] });
    expect(climb.sentence).toBe("They said Level 3 climb. Not scouted yet");
    expect(fuel.sentence).toBe("They said 8-fuel auto. Not scouted yet");
  });

  it("leaves no-shows out and gives each match its proof", () => {
    const fuel = out.get(254)![0];
    expect(fuel.matches.map((m) => [m.matchKey, m.held])).toEqual([
      [mk("qm1"), true],
      [mk("qm2"), true],
      [mk("qm3"), false],
      [mk("qm4"), false],
    ]);
    expect(fuel.matches[0].evidence).toHaveLength(3);
    expect(fuel.matches[0].at).toBe(s(3));
    // Missed, but there's a tap to show: start there.
    expect(fuel.matches[2].evidence).toHaveLength(1);
    expect(fuel.matches[2].at).toBe(s(3));
    // Missed with nothing to show: jump to the start of the match.
    expect(fuel.matches[3]).toEqual({ matchKey: mk("qm4"), held: false, evidence: [], at: 0 });
    expectRealEvidence(out.get(254)!.flatMap((c) => c.matches.flatMap((m) => m.evidence)), eff);
  });

  it("checks a level claim against the highest level reached", () => {
    const climb = out.get(254)![1];
    expect(climb.matches.map((m) => m.held)).toEqual([true, false, false, false]);
    expect(climb.matches[1].at).toBe(s(150)); // the Level 1 tap
  });
});

describe("claimSentence", () => {
  it("handles zero, one and many", () => {
    expect(claimSentence("Level 2 climb", 0, 0)).toBe("They said Level 2 climb. Not scouted yet");
    expect(claimSentence("Level 2 climb", 0, 1)).toBe("They said Level 2 climb. We saw it work 0 of 1 time");
    expect(claimSentence("Level 2 climb", 5, 7)).toBe("They said Level 2 climb. We saw it work 5 of 7 times");
  });
});
