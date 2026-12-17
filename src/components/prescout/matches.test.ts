import { describe, expect, it } from "vitest";
import type { TbaMatch } from "@/lib/tba/types";
import { eventDates, record, resultFor, sides, upcomingFor, youtubeUrl } from "./matches";

function match(n: number, red: number[], blue: number[], score?: [number, number]): TbaMatch {
  const [r, b] = score ?? [-1, -1];
  return {
    key: `2026x_qm${n}`,
    comp_level: "qm",
    set_number: 1,
    match_number: n,
    event_key: "2026x",
    alliances: {
      red: { score: r, team_keys: red.map((t) => `frc${t}`) },
      blue: { score: b, team_keys: blue.map((t) => `frc${t}`) },
    },
    winning_alliance: score ? (r > b ? "red" : b > r ? "blue" : "") : "",
    time: 1000 + n,
    predicted_time: 1000 + n,
    actual_time: score ? 1000 + n : null,
    score_breakdown: null,
    videos: [],
  };
}

describe("sides", () => {
  it("finds partners and opponents", () => {
    expect(sides(match(1, [686, 2, 3], [4, 5, 6]), 686)).toEqual({ color: "red", partners: [2, 3], opponents: [4, 5, 6] });
    expect(sides(match(1, [1, 2, 3], [4, 686, 6]), 686)).toEqual({ color: "blue", partners: [4, 6], opponents: [1, 2, 3] });
  });
  it("is null when the team isn't playing", () => {
    expect(sides(match(1, [1, 2, 3], [4, 5, 6]), 686)).toBeNull();
  });
});

describe("results", () => {
  const played = [
    match(1, [686, 2, 3], [4, 5, 6], [100, 90]),
    match(2, [1, 2, 3], [686, 5, 6], [100, 90]),
    match(3, [686, 2, 3], [4, 5, 6], [80, 80]),
  ];
  it("reads wins, losses and ties from the team's side", () => {
    expect(played.map((m) => resultFor(m, 686)?.result)).toEqual(["W", "L", "T"]);
    expect(resultFor(played[1], 686)).toMatchObject({ color: "blue", ours: 90, theirs: 100 });
  });
  it("has no result before a match is played", () => {
    expect(resultFor(match(4, [686, 2, 3], [4, 5, 6]), 686)?.result).toBeNull();
  });
  it("counts a record", () => {
    expect(record(played, 686)).toEqual({ wins: 1, losses: 1, ties: 1 });
  });
  it("lists upcoming matches in order", () => {
    const later = [match(9, [686, 1, 2], [3, 4, 5]), match(5, [1, 2, 3], [4, 5, 686]), match(6, [1, 2, 3], [4, 5, 6])];
    expect(upcomingFor({ matches: [...played, ...later] }, 686).map((m) => m.match_number)).toEqual([5, 9]);
  });
});

describe("formatting", () => {
  it("links YouTube at a second", () => {
    expect(youtubeUrl("abcdefghijk", 93.7)).toBe("https://www.youtube.com/watch?v=abcdefghijk&t=93s");
    expect(youtubeUrl("abcdefghijk")).toBe("https://www.youtube.com/watch?v=abcdefghijk");
  });
  it("shortens event dates", () => {
    expect(eventDates("2026-03-20", "2026-03-22")).toBe("Mar 20–22");
    expect(eventDates("2026-03-30", "2026-04-01")).toBe("Mar 30–Apr 1");
    expect(eventDates("2026-03-20", "2026-03-20")).toBe("Mar 20");
  });
});
