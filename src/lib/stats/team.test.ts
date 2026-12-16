import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import type { Tap } from "@/lib/model";
import { applyCorrections } from "./corrections";
import type { AverageSummary, BestSummary, RateSummary } from "./team";
import { consistencyLabel, numbersAgree, teamStats } from "./team";
import { allEvidence, correction, expectRealEvidence, mk, report, s, tbaMatch } from "./test-helpers";

/** n teleop fuel as +10 and +1 taps, one second apart from `start` seconds. */
function fuel(n: number, start = 40): Tap[] {
  const taps: Tap[] = [];
  let t = s(start);
  for (let i = 0; i < Math.floor(n / 10); i++, t += 10) taps.push({ t, c: "FT" });
  for (let i = 0; i < n % 10; i++, t += 10) taps.push({ t, c: "F1" });
  return taps;
}

const climb = (level: 0 | 1 | 2 | 3): Tap[] => (level ? [{ t: s(150), c: `E${level}` }] : []);

describe("teamStats, one scout per match", () => {
  const teleop = [10, 20, 30, 40, 50, 60, 70, 80, 90];
  const levels: (0 | 1 | 2 | 3)[] = [1, 1, 1, 2, 2, 2, 3, 0, 0];
  const broke = new Set([2, 5, 8]);
  // Shuffled on purpose: order must come from the match keys.
  const reports = [5, 1, 9, 3, 7, 2, 8, 4, 6].map((q) =>
    report({
      team: 254,
      match: `qm${q}`,
      taps: [
        ...fuel(teleop[q - 1]),
        ...climb(levels[q - 1]),
        ...(broke.has(q) ? [{ t: s(100), c: "BD" }] : []),
        ...(q === 9 ? [{ t: s(155), c: "EF" }] : []),
      ],
    }),
  );
  const eff = applyCorrections(reports, []);
  const stats = teamStats(rebuilt, eff).get(254)!;

  it("orders matches by key", () => {
    expect(stats.matches.map((m) => m.matchKey)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((q) => mk(`qm${q}`)));
    expect(stats.played).toBe(9);
    expect(stats.doubleScouted).toBe(0);
  });

  it("averages: mean, p75, last 4, sd, n and per-match values", () => {
    const tf = stats.metrics.teleopFuel as AverageSummary;
    expect(tf.summary).toBe("average");
    expect(tf.n).toBe(9);
    expect(tf.mean).toBe(50);
    expect(tf.p75).toBe(70);
    expect(tf.recent).toBe(75);
    expect(tf.sd).toBeCloseTo(Math.sqrt(750), 10);
    expect(tf.matches.map((m) => m.value)).toEqual(teleop);
    expect(tf.agreement).toBeNull();
    // The 30-fuel match: three +10 taps.
    expect(tf.matches[2].evidence).toHaveLength(3);
  });

  it("rates: 3 of 9 breakdowns, and tapping plays exactly those 3", () => {
    const bd = stats.metrics.breakdown as RateSummary;
    expect(bd.summary).toBe("rate");
    expect(bd.higherIsBetter).toBe(false);
    expect([bd.yes, bd.n]).toEqual([3, 9]);
    expect(bd.rate).toBeCloseTo(1 / 3);
    expect(bd.yesMatches.map((m) => m.matchKey)).toEqual([mk("qm2"), mk("qm5"), mk("qm8")]);
    expect(bd.noMatches).toHaveLength(6);
    expect(bd.evidence).toHaveLength(3);
    expect(bd.evidence.every((e) => e.t === s(100))).toBe(true);
    expect(bd.evidence.map((e) => e.reportId)).toEqual(bd.yesMatches.map((m) => m.byReport[0].reportId));
    const byId = new Map(eff.map((r) => [r.id, r]));
    for (const e of bd.evidence) expect(byId.get(e.reportId)!.taps[e.tap].c).toBe("BD");
  });

  it("best: the max and how many matches at each level", () => {
    const cl = stats.metrics.climbLevel as BestSummary;
    expect(cl.summary).toBe("best");
    expect(cl.best).toBe(3);
    expect(cl.bestMatches.map((m) => m.matchKey)).toEqual([mk("qm7")]);
    expect(cl.counts.map(({ value, n }) => [value, n])).toEqual([
      [3, 1],
      [2, 3],
      [1, 3],
      [0, 2],
    ]);
    // A failed climb is 0, and its proof is the "No climb" tap.
    const q9 = cl.matches.find((m) => m.matchKey === mk("qm9"))!;
    expect(q9.value).toBe(0);
    expect(q9.evidence.map((e) => e.t)).toEqual([s(155)]);
  });

  it("every evidence TapRef points at a real tap with the right t", () => {
    const ev = allEvidence(stats);
    expect(ev.length).toBeGreaterThan(100);
    expectRealEvidence(ev, eff);
  });

  it("measures consistency on points", () => {
    const pts = stats.metrics.points as AverageSummary;
    expect(stats.consistency.metric).toBe("points");
    expect(stats.consistency.value).toBeCloseTo(1 - pts.sd! / pts.mean!, 10);
  });
});

describe("double scouting", () => {
  const a1 = report({ team: 686, match: "qm1", scout: "ana", taps: [...fuel(20), ...climb(2)] });
  const b1 = report({ team: 686, match: "qm1", scout: "ben", taps: fuel(24) });
  const a2 = report({ team: 686, match: "qm2", scout: "ana", taps: [...fuel(20), ...climb(3)] });
  const b2 = report({ team: 686, match: "qm2", scout: "ben", taps: [...fuel(26), ...climb(3)] });
  const a3 = report({ team: 686, match: "qm3", scout: "ana", taps: fuel(30) });
  const eff = applyCorrections([a1, b1, a2, b2, a3], []);
  const stats = teamStats(rebuilt, eff).get(686)!;
  const [q1, q2, q3] = stats.matches;

  it("groups by (team, match): two reports make one match", () => {
    expect(stats.matches).toHaveLength(3);
    expect(q1.reports.map((r) => r.reportId)).toEqual([a1.id, b1.id]);
    expect(stats.doubleScouted).toBe(2);
    expect((stats.metrics.teleopFuel as AverageSummary).n).toBe(3);
  });

  it("averages numbers, and keeps each scout's evidence tagged with their report", () => {
    const tf = q1.metrics.teleopFuel;
    expect(tf.value).toBe(22);
    expect(tf.byReport.map((b) => [b.scoutId, b.value])).toEqual([
      ["ana", 20],
      ["ben", 24],
    ]);
    expect(tf.evidence.filter((e) => e.reportId === a1.id)).toHaveLength(2);
    expect(tf.evidence.filter((e) => e.reportId === b1.id)).toHaveLength(6);
    expectRealEvidence(tf.evidence, eff);
  });

  it("says yes if any scout saw it, with evidence only from scouts who did", () => {
    const eg = q1.metrics.endgame;
    expect(eg.value).toBe(true);
    expect(eg.evidence).toEqual([{ reportId: a1.id, tap: 2, t: s(150) }]);
    expect(eg.agree).toBe(false);
  });

  it("takes the highest level a scout saw", () => {
    expect(q1.metrics.climbLevel.value).toBe(2);
    expect(q1.metrics.climbLevel.agree).toBe(false);
    expect(q2.metrics.climbLevel.value).toBe(3);
    expect(q2.metrics.climbLevel.agree).toBe(true);
    expect(q2.metrics.climbLevel.evidence.map((e) => e.reportId).sort()).toEqual([a2.id, b2.id].sort());
  });

  it("records agreement per metric", () => {
    expect(q1.metrics.teleopFuel.agree).toBe(true); // 20 vs 24: within 20% of 24
    expect(q2.metrics.teleopFuel.agree).toBe(false); // 20 vs 26: off by 6, allowed 5.2
    expect(q3.metrics.teleopFuel.agree).toBeNull(); // one scout
    expect(q1.metrics.breakdown.agree).toBe(true);
    expect(stats.metrics.teleopFuel.agreement).toEqual({ agreed: 1, compared: 2 });
    expect(stats.metrics.endgame.agreement).toEqual({ agreed: 1, compared: 2 });
    expect(stats.metrics.climbLevel.agreement).toEqual({ agreed: 1, compared: 2 });
  });

  it("every evidence TapRef is real", () => {
    expectRealEvidence(allEvidence(stats), eff);
  });
});

describe("numbersAgree", () => {
  it.each([
    [[0, 2], true],
    [[0, 3], false],
    [[10, 12], true],
    [[10, 13], false],
    [[20, 25], true], // 5 ≤ 20% of 25
    [[20, 26], false],
    [[100, 120], true],
    [[100, 126], false],
    [[7, 8, 9], true],
    [[7, 8, 10], false],
  ])("%j → %s", (values, ok) => {
    expect(numbersAgree(values)).toBe(ok);
  });
});

describe("no-shows", () => {
  const r1 = report({ team: 1114, match: "qm1", noShow: true });
  const r2 = report({ team: 1114, match: "qm2", taps: [...fuel(10), { t: s(90), c: "DD" }] });
  const r3a = report({ team: 1114, match: "qm3", scout: "ana", noShow: true });
  const r3b = report({ team: 1114, match: "qm3", scout: "ben", taps: fuel(12) });
  const stats = teamStats(rebuilt, applyCorrections([r1, r2, r3a, r3b], [])).get(1114)!;

  it("are listed but don't count toward n", () => {
    expect(stats.noShows).toEqual([mk("qm1")]);
    expect(stats.played).toBe(2);
    expect(stats.matches[0].metrics.points.value).toBeNull();
    const tf = stats.metrics.teleopFuel as AverageSummary;
    expect(tf.n).toBe(2);
    expect(tf.mean).toBe(11);
    const bd = stats.metrics.breakdown as RateSummary;
    expect([bd.yes, bd.n]).toEqual([1, 2]);
  });

  it("one scout's no-show doesn't erase the other scout's data", () => {
    const q3 = stats.matches[2];
    expect(q3.noShow).toBe(false);
    expect(q3.metrics.teleopFuel.value).toBe(12);
    expect(q3.metrics.teleopFuel.agree).toBeNull();
  });
});

describe("corrections in team stats", () => {
  it("skips discarded reports but lists them", () => {
    const keep = report({ team: 3, match: "qm1", taps: fuel(10) });
    const drop = report({ team: 3, match: "qm2", taps: fuel(90) });
    const eff = applyCorrections([keep, drop], [correction({ targetId: drop.id, kind: "discard" })]);
    const stats = teamStats(rebuilt, eff).get(3)!;
    expect(stats.matches.map((m) => m.matchKey)).toEqual([mk("qm1")]);
    expect(stats.discarded.map((r) => r.id)).toEqual([drop.id]);
    expect((stats.metrics.teleopFuel as AverageSummary).mean).toBe(10);
  });

  it("counts a team-corrected report for the new team", () => {
    const r = report({ team: 3, match: "qm1", taps: fuel(10) });
    const out = teamStats(rebuilt, applyCorrections([r], [correction({ targetId: r.id, kind: "team", value: 4 })]));
    expect([...out.keys()]).toEqual([4]);
  });

  it("uses shifted times, so a late start moves taps into the right phase", () => {
    // The scout pressed Start 3 s late, so every tap reads 3 s early. Shifting +3 s
    // moves a shot logged at 18 s to 21 s, out of auto and into teleop.
    const r = report({ team: 5, match: "qm1", taps: [{ t: s(18), c: "F5" }] });
    const before = teamStats(rebuilt, applyCorrections([r], [])).get(5)!;
    expect(before.matches[0].metrics.autoFuel.value).toBe(5);
    const eff = applyCorrections([r], [correction({ targetId: r.id, kind: "shift", value: 30 })]);
    const after = teamStats(rebuilt, eff).get(5)!;
    expect(after.matches[0].metrics.autoFuel.value).toBe(0);
    expect(after.matches[0].metrics.teleopFuel.value).toBe(5);
    expect(after.matches[0].metrics.teleopFuel.evidence).toEqual([{ reportId: r.id, tap: 0, t: s(21) }]);
    expectRealEvidence(after.matches[0].metrics.teleopFuel.evidence, eff);
  });

  it("lists flags", () => {
    const r = report({ team: 6, match: "qm4" });
    const eff = applyCorrections([r], [correction({ targetId: r.id, kind: "flag", note: "Phone died", byName: "Sam" })]);
    expect(teamStats(rebuilt, eff).get(6)!.flags).toEqual([{ matchKey: mk("qm4"), reportId: r.id, note: "Phone died", byName: "Sam" }]);
  });
});

describe("match order", () => {
  const vals: Record<string, number> = { qm1: 10, qm2: 20, qm10: 100, qm3: 30, sf1m1: 50, f1m1: 60 };
  const reports = Object.entries(vals).map(([k, n]) => report({ team: 9, match: k, taps: fuel(n) }));
  const eff = applyCorrections(reports, []);

  it("sorts by comp level, set and match number without TBA", () => {
    const stats = teamStats(rebuilt, eff).get(9)!;
    expect(stats.matches.map((m) => m.matchKey)).toEqual(["qm1", "qm2", "qm3", "qm10", "sf1m1", "f1m1"].map(mk));
    expect((stats.metrics.teleopFuel as AverageSummary).recent).toBe((30 + 100 + 50 + 60) / 4);
  });

  it("follows TBA's order when matches are passed, unknown matches last", () => {
    const tba = ["qm2", "qm1", "qm10", "f1m1", "sf1m1"].map((k) => tbaMatch(k, [], []));
    const stats = teamStats(rebuilt, eff, { matches: tba }).get(9)!;
    expect(stats.matches.map((m) => m.matchKey)).toEqual(["qm2", "qm1", "qm10", "f1m1", "sf1m1", "qm3"].map(mk));
    expect((stats.metrics.teleopFuel as AverageSummary).recent).toBe((100 + 60 + 50 + 30) / 4);
  });
});

describe("consistency", () => {
  const team = (id: number, pts: number[]) =>
    teamStats(rebuilt, applyCorrections(pts.map((n, i) => report({ team: id, match: `qm${i + 1}`, taps: fuel(n) })), [])).get(id)!.consistency;

  it("labels steady, swingy and all over the place", () => {
    expect(team(1, [50, 50, 50])).toEqual({ metric: "points", value: 1, label: "Steady" });
    const swingy = team(2, [40, 60, 80]); // mean 60, sd 20
    expect(swingy.value).toBeCloseTo(2 / 3);
    expect(swingy.label).toBe("Swingy");
    const wild = team(3, [10, 50, 90]); // mean 50, sd 40
    expect(wild.value).toBeCloseTo(0.2);
    expect(wild.label).toBe("All over the place");
  });

  it("clamps to 0 and handles a mean of 0", () => {
    expect(team(4, [0, 0, 100]).value).toBe(0);
    expect(team(5, [0, 0, 0]).value).toBe(1);
  });

  it("is null under 3 matches", () => {
    expect(team(6, [10, 20])).toEqual({ metric: "points", value: null, label: null });
  });

  it("uses the label thresholds 0.75 and 0.5", () => {
    expect(consistencyLabel(0.75)).toBe("Steady");
    expect(consistencyLabel(0.7499)).toBe("Swingy");
    expect(consistencyLabel(0.5)).toBe("Swingy");
    expect(consistencyLabel(0.4999)).toBe("All over the place");
    expect(consistencyLabel(null)).toBeNull();
  });

  it("falls back to the first average metric without a points metric", () => {
    const game = { ...rebuilt, metrics: rebuilt.metrics.filter((m) => m.id !== "points") };
    const reports = [10, 10, 10].map((n, i) => report({ team: 7, match: `qm${i + 1}`, taps: fuel(n) }));
    expect(teamStats(game, applyCorrections(reports, [])).get(7)!.consistency.metric).toBe("autoFuel");
  });
});
