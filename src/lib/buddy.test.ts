import { describe, expect, it } from "vitest";
import { afterMatchLine, countToday, homeLine, MILESTONES, thanksLine } from "./buddy";

describe("buddy lines", () => {
  it("throws a party at milestones", () => {
    for (const total of MILESTONES) {
      expect(afterMatchLine({ total, today: 1, team: 254, match: "Q4", seed: "a" }).mood).toBe("party");
    }
    expect(afterMatchLine({ total: 7, today: 3, team: 254, match: "Q4", seed: "a" }).mood).toBe("cheer");
  });

  it("keeps the same line for the same seed", () => {
    const a = afterMatchLine({ total: 7, today: 3, team: 254, match: "Q4", seed: "report-1" });
    const b = afterMatchLine({ total: 7, today: 3, team: 254, match: "Q4", seed: "report-1" });
    expect(a).toEqual(b);
  });

  it("names the next match on Home, or says take a break", () => {
    expect(homeLine({ today: 2, total: 9, next: "Q19", seed: "x" }).text).toContain("Q19");
    expect(homeLine({ today: 2, total: 9, next: null, seed: "x" }).text).toBe("2 matches today. Break time, you earned it.");
    expect(homeLine({ today: 0, total: 0, next: null, seed: "x" }).text).toContain("Bessie");
  });

  it("counts only today's reports", () => {
    const now = new Date(2026, 11, 19, 15).getTime();
    const yesterday = new Date(2026, 11, 18, 15).getTime();
    expect(countToday([now - 1000, now - 3600_000, yesterday, null], now)).toBe(2);
  });
});

describe("buddy turns", () => {
  it("says something different on the next turn", () => {
    const o = { total: 7, today: 3, team: 254, match: "Q4", seed: "report-1" };
    expect(afterMatchLine(o, 0).text).not.toBe(afterMatchLine(o, 1).text);
  });

  it("thanks the scout and names their pick", () => {
    expect(thanksLine({ top: 4050, seed: "r" }).text).toContain("4050");
  });
});
