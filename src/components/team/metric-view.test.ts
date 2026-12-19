import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import { applyCorrections, claimsVsReality, teamStats, type TeamStats } from "@/lib/stats";
import { mk, pit, report, s } from "@/lib/stats/test-helpers";
import type { TbaMatch } from "@/lib/tba/types";
import {
  betterMarks,
  claimView,
  consistencyView,
  formatNumber,
  formatPrimary,
  formatValue,
  matchSummary,
  metricViews,
  parseTeam,
  parseTeams,
  pitRows,
  primaryValue,
  reportPlayItems,
  typicalTimes,
  upcomingMatches,
  type ViewContext,
} from "./metric-view";

// 254: climbs in 2 of 4 (one failed climb tapped, one nothing tapped), auto fuel 3/5/0/2.
const reports = [
  report({ team: 254, match: "qm1", taps: [[s(3), "F1"], [s(5), "F1"], [s(7), "F1"], [s(150), "E3"]] }),
  report({ team: 254, match: "qm2", taps: [[s(3), "F5"], [s(152), "EF"]] }),
  report({ team: 254, match: "qm3", taps: [[s(60), "F5"], [s(80), "BD"]] }),
  report({ team: 254, match: "qm4", taps: [[s(4), "F1"], [s(6), "F1"], [s(148), "E1"]] }),
  report({ team: 118, match: "qm1", taps: [[s(2), "F5"], [s(140), "E2"]] }),
];
const effective = applyCorrections(reports, []);
const teams = teamStats(rebuilt, effective);
const stats = teams.get(254)!;
const typical = typicalTimes(teams.values(), rebuilt);
const ctx: ViewContext = {
  game: rebuilt,
  team: 254,
  reports: new Map(effective.map((r) => [r.id, r])),
  typical,
};
const views = metricViews(stats, ctx);
const view = (id: string) => views.find((v) => v.def.id === id)!;

describe("formatting", () => {
  it("rounds to one decimal and drops .0", () => {
    expect(formatNumber(4.25)).toBe("4.3");
    expect(formatNumber(4)).toBe("4");
    expect(formatNumber(null)).toBe("–");
    expect(formatValue(true)).toBe("Yes");
    expect(formatValue(false)).toBe("No");
    expect(formatValue(null)).toBe("–");
  });

  it("gives each summary kind its figure", () => {
    expect(formatPrimary(stats.metrics.autoFuel)).toBe("2.5");
    expect(formatPrimary(stats.metrics.endgame)).toBe("2 of 4");
    expect(formatPrimary(stats.metrics.climbLevel)).toBe("3");
    expect(primaryValue(stats.metrics.endgame)).toBe(0.5);
    expect(formatPrimary(undefined)).toBe("–");
  });
});

describe("betterMarks", () => {
  it("marks the best value", () => {
    expect(betterMarks([3, 5, 1], true)).toEqual([false, true, false]);
    expect(betterMarks([3, 5, 1], false)).toEqual([false, false, true]);
  });
  it("marks ties for best, and nothing when all agree or there's only one", () => {
    expect(betterMarks([5, 5, 1], true)).toEqual([true, true, false]);
    expect(betterMarks([2, 2], true)).toEqual([false, false]);
    expect(betterMarks([2, null], true)).toEqual([false, false]);
    expect(betterMarks([23.84, 23.76, 23.4], true, 1)).toEqual([false, false, false].map((_, i) => i < 2));
    expect(betterMarks([23.84, 23.76], true, 1)).toEqual([false, false]);
  });
});

describe("typicalTimes", () => {
  it("is the median first tap per metric across teams, 0 when never tapped", () => {
    // End game evidence firsts: 150, 152, 148, 140 → median 149 s.
    expect(typical.endgame).toBe(s(149));
    expect(typical.defense).toBe(0);
  });
});

describe("metric cards", () => {
  it("average: value, sample, and one chip per match with its value", () => {
    const v = view("autoFuel");
    expect(v.value).toBe("2.5");
    expect(v.sub).toBe("avg in 4 matches");
    expect(v.group!.chips.map((c) => c.note)).toEqual(["3", "5", "0", "2"]);
    // Q3 had no auto fuel: a muted chip at the usual auto moment.
    const q3 = v.group!.chips[2];
    expect(q3.muted).toBe(true);
    expect(v.group!.items[q3.start]).toMatchObject({ matchKey: mk("qm3"), team: 254, label: "Nothing tapped" });
    // Chips start where their match's evidence starts.
    expect(v.group!.chips.map((c) => c.start)).toEqual([0, 3, 4, 5]);
    expect(v.proof).toBe(v.group!.items);
  });

  it("rate where higher is better: chips are the misses, labeled by what was tapped", () => {
    const v = view("endgame");
    expect(v.value).toBe("2 of 4");
    expect(v.sub).toBe("50% of matches");
    expect(v.group!.title).toBe("The 2 misses");
    expect(v.group!.chips.map((c) => [c.matchKey, c.note, c.muted])).toEqual([
      [mk("qm2"), "Climb failed", false],
      [mk("qm3"), "Nothing tapped", true],
    ]);
    // The figure plays the climbs that worked.
    expect(v.proof).toEqual(stats.metrics.endgame.summary === "rate" ? stats.metrics.endgame.evidence : []);
    // A miss with nothing tapped opens where climbs usually happen.
    expect(v.group!.chips[1].t).toBe(s(149));
  });

  it("rate where lower is better: chips are the times it happened", () => {
    const v = view("breakdown");
    expect(v.value).toBe("1 of 4");
    expect(v.group!.title).toBe("Seen in 1 match");
    expect(v.group!.chips[0]).toMatchObject({ matchKey: mk("qm3"), note: "Disabled" });
    expect(v.proof).toBe(v.group!.items);
  });

  it("best: the top value and how often it was reached", () => {
    const v = view("climbLevel");
    expect(v.value).toBe("3");
    expect(v.detail).toBe("Reached 3 in 1 of 4");
  });

  it("no matches: a dash and no chips", () => {
    const empty = teamStats(rebuilt, applyCorrections([report({ team: 9, match: "qm1", noShow: true })], [])).get(9)!;
    const v = metricViews(empty, { ...ctx, team: 9 }).find((x) => x.def.id === "autoFuel")!;
    expect(v.value).toBe("–");
    expect(v.sub).toBe("Not scouted yet");
    expect(v.group).toBeNull();
  });
});

describe("claimView", () => {
  it("splits the checked matches into missed and held, with what we saw", () => {
    const checks = claimsVsReality(rebuilt, [pit(254, { autoFuelClaim: 3 })], teams).get(254)!;
    const c = claimView(checks[0], stats, ctx);
    expect(c.check.sentence).toBe("They said 3-fuel auto. We saw it work 2 of 4 times");
    expect(c.held.map((x) => [x.matchKey, x.note])).toEqual([
      [mk("qm1"), "3"],
      [mk("qm2"), "5"],
    ]);
    expect(c.missed.map((x) => [x.matchKey, x.note])).toEqual([
      [mk("qm3"), "0"],
      [mk("qm4"), "2"],
    ]);
    expect(c.items.length).toBeGreaterThanOrEqual(4);
  });
});

describe("consistencyView", () => {
  it("needs 3 matches, and draws one bar per match", () => {
    const c = consistencyView(stats, ctx)!;
    expect(c.metricLabel).toBe("Points");
    expect(c.bars).toHaveLength(4);
    expect(Math.max(...c.bars.map((b) => b.height))).toBe(1);
    expect(c.sentence).toMatch(/^Points \d/);
  });

  it("says so when there aren't enough matches", () => {
    const one: TeamStats = teams.get(118)!;
    expect(consistencyView(one, { ...ctx, team: 118 })!.sentence).toBe("Needs 3 matches to tell. 1 match so far");
  });
});

describe("matchSummary", () => {
  it("lists the headline metrics in words", () => {
    const tm = stats.matches.find((m) => m.matchKey === mk("qm3"))!;
    const parts = matchSummary(rebuilt, tm);
    expect(parts.map((p) => p.text)).toEqual(["Auto fuel 0", "Teleop fuel 5", "No confirmed auto score", "No end game", "Breakdowns", "Points 5"]);
    expect(parts.find((p) => p.text === "Breakdowns")!.bad).toBe(true);
  });
});

describe("reportPlayItems", () => {
  it("starts at the match start, then every tap that wasn't undone, in time order", () => {
    const items = reportPlayItems({
      id: "r",
      matchKey: mk("qm9"),
      team: 1,
      station: "blue2",
      taps: [{ t: 50 }, { t: 10, u: 1 }, { t: 20 }],
    });
    expect(items).toEqual([
      { matchKey: mk("qm9"), team: 1, t: 0, label: "Match start", station: "blue2" },
      { reportId: "r", tap: 2, t: 20 },
      { reportId: "r", tap: 0, t: 50 },
    ]);
  });
});

describe("upcomingMatches", () => {
  const match = (n: number, red: number[], blue: number[], playedIt: boolean): TbaMatch => ({
    key: mk(`qm${n}`),
    comp_level: "qm",
    set_number: 1,
    match_number: n,
    event_key: "2026mdbob",
    alliances: {
      red: { score: playedIt ? 50 : -1, team_keys: red.map((t) => `frc${t}`) },
      blue: { score: playedIt ? 40 : -1, team_keys: blue.map((t) => `frc${t}`) },
    },
    winning_alliance: "",
    time: null,
    predicted_time: null,
    actual_time: playedIt ? 1 : null,
    score_breakdown: null,
    videos: [],
  });

  it("lists unplayed matches with partners and opponents", () => {
    const out = upcomingMatches(
      {
        matches: [
          match(3, [1, 2, 3], [4, 5, 254], false),
          match(1, [254, 2, 3], [4, 5, 6], true),
          match(2, [7, 8, 9], [4, 5, 6], false),
        ],
      },
      254,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ station: "blue3", partners: [4, 5], opponents: [1, 2, 3] });
  });
});

describe("pitRows", () => {
  it("puts answers in words, skipping blanks and the skip list", () => {
    const rows = pitRows(
      rebuilt,
      { drivetrain: "swerve", trench: false, intake: ["floor", "depot"], issues: "  ", autoFuelClaim: 3, notes: "Nice" },
      new Set(["autoFuelClaim"]),
    );
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Drivetrain", "Swerve"],
      ["Fits under the trench", "No"],
      ["Picks up fuel from", "Floor, Depot"],
      ["Notes", "Nice"],
    ]);
  });
});

describe("parseTeam and parseTeams", () => {
  it("reads team numbers from the URL", () => {
    expect(parseTeam("254")).toBe(254);
    expect(parseTeam(" 686 ")).toBe(686);
    expect(parseTeam("0")).toBeNull();
    expect(parseTeam("abc")).toBeNull();
    expect(parseTeam(null)).toBeNull();
    expect(parseTeams("254,1678,254,x,118,971")).toEqual([254, 1678, 118]);
    expect(parseTeams(null)).toEqual([]);
  });
});
