import { describe, expect, it } from "vitest";
import type { TeamStats } from "./team";
import { scoringTiers } from "./tiers";

const team = (n: number, mean: number | null, played = 3) =>
  [n, { team: n, played, consistency: { metric: "points", value: null, label: null }, metrics: { points: { summary: "average", mean, n: played } } } as unknown as TeamStats] as const;

describe("scoringTiers", () => {
  it("splits the event into thirds", () => {
    const teams = new Map([team(1, 10), team(2, 20), team(3, 30), team(4, 40), team(5, 50), team(6, 60)]);
    const tiers = scoringTiers(teams, "points");
    expect([1, 2, 3, 4, 5, 6].map((t) => tiers.get(t))).toEqual(["a little", "a little", "some", "some", "a lot", "a lot"]);
  });

  it("says nothing until three teams have data", () => {
    expect(scoringTiers(new Map([team(1, 10), team(2, 20), team(3, null)]), "points").size).toBe(0);
  });
});
