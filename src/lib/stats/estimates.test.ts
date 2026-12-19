import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import { eventStats } from "./index";
import { report, s, tbaMatch } from "./test-helpers";

/** n bursts of shooting, each held `secs` seconds. */
const volleys = (n: number, secs = 1, from = 40) => Array.from({ length: n }, (_, i) => ({ t: s(from + i * 5), c: "SV", d: secs * 10 }));
const breakdown = (red: { auto: number; tele: number }, blue = { auto: 0, tele: 0 }) => ({
  red: { hubScore: { autoCount: red.auto, teleopCount: red.tele }, totalPoints: 0 },
  blue: { hubScore: { autoCount: blue.auto, teleopCount: blue.tele }, totalPoints: 0 },
});

const fuel = (stats: ReturnType<typeof eventStats>, team: number) => {
  const m = stats.teams.get(team)!.metrics.teleopFuel;
  return m.summary === "average" ? m.mean : null;
};

describe("shooting time turned into fuel", () => {
  it("splits the official count by share of volleys when the whole alliance was scouted", () => {
    const m = tbaMatch("qm1", [1, 2, 3], [4, 5, 6], breakdown({ auto: 0, tele: 60 }));
    const reports = [
      report({ team: 1, match: "qm1", taps: volleys(3) }),
      report({ team: 2, match: "qm1", taps: volleys(2) }),
      report({ team: 3, match: "qm1", taps: volleys(1) }),
    ];
    const stats = eventStats({ game: rebuilt, reports, corrections: [], pit: [], bundle: { matches: [m] } as never });
    expect([fuel(stats, 1), fuel(stats, 2), fuel(stats, 3)]).toEqual([30, 20, 10]);
    expect(stats.estimates.find((e) => e.id === "teleopFuel")).toMatchObject({ eventRate: 10, calibratedFrom: 1 });
  });

  it("uses the event's rate for a robot whose partners weren't scouted, capped at the alliance total", () => {
    const full = tbaMatch("qm1", [1, 2, 3], [4, 5, 6], breakdown({ auto: 0, tele: 60 }));
    const partial = tbaMatch("qm2", [7, 8, 9], [10, 11, 12], breakdown({ auto: 0, tele: 25 }));
    const reports = [
      report({ team: 1, match: "qm1", taps: volleys(3) }),
      report({ team: 2, match: "qm1", taps: volleys(2) }),
      report({ team: 3, match: "qm1", taps: volleys(1) }),
      // 4 volleys at the event's 10 per volley would be 40, more than the alliance's 25.
      report({ team: 7, match: "qm2", taps: volleys(4) }),
    ];
    const stats = eventStats({ game: rebuilt, reports, corrections: [], pit: [], bundle: { matches: [full, partial] } as never });
    expect(fuel(stats, 7)).toBe(25);
  });

  it("guesses with the game's fallback before any official scores", () => {
    // 2 bursts of 2 s at the fallback 3 fuel a second.
    const stats = eventStats({ game: rebuilt, reports: [report({ team: 1, match: "qm1", taps: volleys(2, 2) })], corrections: [], pit: [], bundle: null });
    expect(fuel(stats, 1)).toBe(12);
  });

  it("weighs a long burst more than a quick one, and counts a quick tap as a second", () => {
    const m = tbaMatch("qm1", [1, 2, 3], [4, 5, 6], breakdown({ auto: 0, tele: 50 }));
    const reports = [
      report({ team: 1, match: "qm1", taps: volleys(1, 4) }),
      report({ team: 2, match: "qm1", taps: [{ t: s(40), c: "SV" }] }),
      report({ team: 3, match: "qm1", taps: [] }),
    ];
    const stats = eventStats({ game: rebuilt, reports, corrections: [], pit: [], bundle: { matches: [m] } as never });
    expect([fuel(stats, 1), fuel(stats, 2), fuel(stats, 3)]).toEqual([40, 10, 0]);
  });

  it("doesn't check estimated fuel against the official total it came from", () => {
    const m = tbaMatch("qm1", [1, 2, 3], [4, 5, 6], breakdown({ auto: 0, tele: 60 }));
    const reports = [1, 2, 3].map((team) => report({ team, match: "qm1", taps: volleys(2) }));
    const stats = eventStats({ game: rebuilt, reports, corrections: [], pit: [], bundle: { matches: [m] } as never });
    expect(stats.tba.alliance.filter((c) => c.metric === "teleopFuel")).toHaveLength(0);
  });

  it("still counts exact fuel from old reports", () => {
    const old = report({ team: 1, match: "qm1", taps: [[s(40), "F5"], [s(45), "F1"]] });
    const stats = eventStats({ game: rebuilt, reports: [old], corrections: [], pit: [], bundle: null });
    expect(fuel(stats, 1)).toBe(6);
  });
});
