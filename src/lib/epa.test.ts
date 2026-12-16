import { describe, expect, it } from "vitest";
import { compareByTime, computeEpa, dedupeMatches, defaultPrior, EARLY_MATCHES, K_EARLY, K_LATE } from "./epa";
import type { TbaMatch } from "./tba/types";

/** A minimal TBA match. Score -1 means unplayed. */
function m(o: {
  key: string;
  red: (number | string)[];
  blue: (number | string)[];
  redScore: number;
  blueScore: number;
  time: number | null;
  level?: TbaMatch["comp_level"];
  redFouls?: number;
  blueFouls?: number;
  surrogates?: number[];
}): TbaMatch {
  const keys = (ts: (number | string)[]) => ts.map((t) => (typeof t === "number" ? `frc${t}` : t));
  const breakdown =
    o.redFouls !== undefined || o.blueFouls !== undefined
      ? { red: { foulPoints: o.redFouls ?? 0 }, blue: { foulPoints: o.blueFouls ?? 0 } }
      : null;
  return {
    key: o.key,
    comp_level: o.level ?? "qm",
    set_number: 1,
    match_number: Number(o.key.replace(/\D/g, "").slice(-4)) || 1,
    event_key: o.key.split("_")[0],
    alliances: {
      red: { score: o.redScore, team_keys: keys(o.red), surrogate_team_keys: keys((o.surrogates ?? []).filter((t) => o.red.includes(t))) },
      blue: { score: o.blueScore, team_keys: keys(o.blue), surrogate_team_keys: keys((o.surrogates ?? []).filter((t) => o.blue.includes(t))) },
    },
    winning_alliance: "",
    time: o.time,
    predicted_time: null,
    actual_time: o.redScore >= 0 ? o.time : null,
    score_breakdown: breakdown,
    videos: [],
  };
}

/** Small seeded PRNG so the synthetic season is the same every run. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 18 teams whose robots really add 5, 8, 11, ... 56 points; random alliances; a little noise. */
function syntheticSeason(matches = 180, noise = 3) {
  const truth = new Map<number, number>();
  for (let i = 0; i < 18; i++) truth.set(100 + i, 5 + 3 * i);
  const teams = [...truth.keys()];
  const rand = mulberry32(686);
  const out: TbaMatch[] = [];
  for (let i = 0; i < matches; i++) {
    const six = shuffle(teams, rand).slice(0, 6);
    const score = (ts: number[]) =>
      Math.round(ts.reduce((s, t) => s + truth.get(t)!, 0) + (rand() * 2 - 1) * noise);
    out.push(
      m({
        key: `2026syn_qm${i + 1}`,
        red: six.slice(0, 3),
        blue: six.slice(3),
        redScore: score(six.slice(0, 3)),
        blueScore: score(six.slice(3)),
        time: 1_770_000_000 + i * 420,
      }),
    );
  }
  return { truth, matches: out };
}

describe("computeEpa", () => {
  it("converges toward each robot's true contribution", () => {
    const { truth, matches } = syntheticSeason();
    const epa = computeEpa(matches);
    const errors = [...truth].map(([team, real]) => Math.abs(epa[team].total - real));
    const meanError = errors.reduce((s, e) => s + e, 0) / errors.length;
    // Starting everyone at the prior is off by ~13 points on average.
    expect(meanError).toBeLessThan(2.5);
    expect(Math.max(...errors)).toBeLessThan(6);
    // And the order is right where it matters: best and worst robots.
    const ranked = Object.values(epa).sort((a, b) => b.total - a.total).map((e) => e.team);
    expect(ranked.slice(0, 2).sort()).toEqual([116, 117]);
    expect(ranked.slice(-2).sort()).toEqual([100, 101]);
  });

  it("returns total only, from our own model", () => {
    const { matches } = syntheticSeason(30);
    for (const e of Object.values(computeEpa(matches))) {
      expect(e).toMatchObject({ auto: null, teleop: null, endgame: null, source: "steakout" });
      expect(Number.isFinite(e.total)).toBe(true);
    }
  });

  it("gives the same answer whatever order the matches come in, and ignores duplicates", () => {
    const { matches } = syntheticSeason(120);
    const expected = computeEpa(matches);
    const rand = mulberry32(1);
    for (let i = 0; i < 5; i++) {
      const shuffled = shuffle([...matches, ...matches.slice(0, 20)], rand);
      expect(computeEpa(shuffled)).toEqual(expected);
    }
  });

  it("stays deterministic when matches share a time or have none", () => {
    const { matches } = syntheticSeason(60);
    const sameTime = matches.map((x, i) => ({ ...x, time: 1_770_000_000 + Math.floor(i / 6) * 600, actual_time: null }));
    const noTime = matches.map((x) => ({ ...x, time: null, actual_time: null }));
    for (const set of [sameTime, noTime]) {
      const a = computeEpa(set);
      const b = computeEpa([...set].reverse());
      expect(b).toEqual(a);
    }
  });

  it("ignores unplayed matches", () => {
    const { matches } = syntheticSeason(60);
    const expected = computeEpa(matches);
    const unplayed = [
      m({ key: "2026syn_qm900", red: [100, 101, 102], blue: [103, 104, 9999], redScore: -1, blueScore: -1, time: 1_770_000_100 }),
      m({ key: "2026syn_qm901", red: [117, 116, 115], blue: [114, 113, 9999], redScore: -1, blueScore: -1, time: null }),
    ];
    const result = computeEpa([...unplayed, ...matches]);
    expect(result).toEqual(expected);
    expect(result[9999]).toBeUndefined();
  });

  it("starts at the mean no-foul alliance score of the first matches / 3", () => {
    const matches = [
      m({ key: "a_qm2", red: [1, 2, 3], blue: [4, 5, 6], redScore: 90, blueScore: 0, time: 200 }),
      m({ key: "a_qm1", red: [1, 2, 3], blue: [4, 5, 6], redScore: 60, blueScore: 30, time: 100, redFouls: 15 }),
    ];
    // (45 + 30 + 90 + 0) / 4 / 3
    expect(defaultPrior(matches)).toBeCloseTo(13.75);
  });

  it("gives listed teams with no matches the prior, or the override", () => {
    const one = [m({ key: "a_qm1", red: [1, 2, 3], blue: [4, 5, 6], redScore: 30, blueScore: 30, time: 100 })];
    expect(computeEpa(one, { teams: [42] })[42].total).toBeCloseTo(10);
    expect(computeEpa(one, { prior: 7, teams: [42] })[42].total).toBe(7);
    expect(computeEpa([], { teams: [42] })).toEqual({});
    expect(computeEpa([], { prior: 12, teams: [42] })[42].total).toBe(12);
  });

  it("leaves out the points the other alliance gave away in fouls", () => {
    // Red scored 60, but 15 of that came from blue's fouls: 45 earned, 30 expected.
    const epa = computeEpa(
      [m({ key: "a_qm1", red: [1, 2, 3], blue: [4, 5, 6], redScore: 60, blueScore: 30, time: 100, redFouls: 15 })],
      { prior: 10 },
    );
    expect(epa[1].total).toBeCloseTo(10 + (K_EARLY * 15) / 3);
    expect(epa[4].total).toBeCloseTo(10);
  });

  it("counts playoff matches half", () => {
    const epa = computeEpa(
      [m({ key: "a_sf1m1", level: "sf", red: [1, 2, 3], blue: [4, 5, 6], redScore: 60, blueScore: 30, time: 100 })],
      { prior: 10 },
    );
    expect(epa[1].total).toBeCloseTo(10 + (0.5 * K_EARLY * 30) / 3);
  });

  it("learns fast for a team's first 6 matches, then slower", () => {
    const matches = Array.from({ length: EARLY_MATCHES + 1 }, (_, i) =>
      m({ key: `a_qm${i + 1}`, red: [1, 2, 3], blue: [4, 5, 6], redScore: 30, blueScore: 0, time: 100 * (i + 1) }),
    );
    // The alliance total closes k of the gap to 30 each match.
    let sum = 0;
    for (let i = 0; i < EARLY_MATCHES; i++) sum += K_EARLY * (30 - sum);
    sum += K_LATE * (30 - sum);
    expect(computeEpa(matches, { prior: 0 })[1].total).toBeCloseTo(sum / 3);
  });

  it("counts surrogates like anyone else", () => {
    const epa = computeEpa(
      [m({ key: "a_qm1", red: [1, 2, 3], blue: [4, 5, 6], redScore: 60, blueScore: 30, time: 100, surrogates: [3] })],
      { prior: 10 },
    );
    expect(epa[3].total).toBeCloseTo(epa[1].total);
    expect(epa[3].total).toBeGreaterThan(10);
  });

  it("keeps offseason B robots apart from the main robot and leaves them out", () => {
    const epa = computeEpa(
      [m({ key: "a_qm1", red: [686, "frc686B", 3], blue: [4, 5, 6], redScore: 60, blueScore: 30, time: 100 })],
      { prior: 10 },
    );
    expect(Object.keys(epa).map(Number).sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 686]);
    expect(epa[686].total).toBeCloseTo(15);
  });
});

describe("match ordering helpers", () => {
  it("sorts by time, then schedule, with untimed matches last", () => {
    const a = m({ key: "x_qm2", red: [], blue: [], redScore: 1, blueScore: 1, time: 50 });
    const b = m({ key: "x_qm1", red: [], blue: [], redScore: 1, blueScore: 1, time: 50 });
    const c = m({ key: "x_qm3", red: [], blue: [], redScore: 1, blueScore: 1, time: null });
    const d = m({ key: "x_qm9", red: [], blue: [], redScore: 1, blueScore: 1, time: 10 });
    expect([c, a, b, d].sort(compareByTime).map((x) => x.key)).toEqual(["x_qm9", "x_qm1", "x_qm2", "x_qm3"]);
  });

  it("keeps the most complete copy of a duplicated match", () => {
    const bare = m({ key: "x_qm1", red: [1], blue: [2], redScore: 10, blueScore: 5, time: 1 });
    const full = { ...bare, score_breakdown: { red: { foulPoints: 0 }, blue: { foulPoints: 0 } } };
    expect(dedupeMatches([bare, full])).toEqual([full]);
    expect(dedupeMatches([full, bare])).toEqual([full]);
  });
});
