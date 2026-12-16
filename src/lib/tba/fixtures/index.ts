/**
 * Hand-written TBA v3 and Statbotics v3 responses for tests. No network.
 *
 * Shapes follow TBA's OpenAPI spec (thebluealliance.com/swagger/api_v3.json):
 * Event, Event_Simple, Team, Match with Match_Score_Breakdown_2026_Alliance,
 * Event_OPRs and Event_Ranking, with every required field present. Statbotics
 * rows follow TeamEvent.to_dict() in Statbotics' source. The event and every
 * number in it are made up. Once there's a TBA key, swap in captured responses.
 */

import type { TbaGet } from "../load";

export const EVENT_KEY = "2026tst";
export const OTHER_EVENT_KEY = "2026oth";
export const TEAMS = [686, 1111, 2199, 4099, 5587, 8592];

/** 2026-03-20 14:00 UTC, the first qualification match. */
export const T0 = 1774015200;

/** YouTube ids are 11 characters. */
export const QM1_CLIP = "qm1ClipAAAA";
export const STREAM = "dayOneStrm1";

type Level = "Level1" | "Level2" | "Level3" | "None";
const NONE: [Level, Level, Level] = ["None", "None", "None"];

/** One alliance's Match_Score_Breakdown_2026_Alliance, every field filled in consistently. */
export function breakdown2026(o: {
  autoFuel: number;
  teleopFuel: number;
  autoTower?: [Level, Level, Level];
  endTower?: [Level, Level, Level];
  /** Points this alliance got for the other alliance's fouls. */
  foulPoints?: number;
  minorFouls?: number;
  majorFouls?: number;
  rp?: number;
}) {
  const autoTower = o.autoTower ?? NONE;
  const endTower = o.endTower ?? NONE;
  const autoTowerPoints = autoTower.filter((l) => l === "Level1").length * 15;
  const endGameTowerPoints = endTower.reduce((s, l) => s + { Level1: 10, Level2: 20, Level3: 30, None: 0 }[l], 0);
  // Teleop fuel spread over transition, four shifts and end game.
  const share = Math.floor(o.teleopFuel / 6);
  const p = [share, share, share, share, share, o.teleopFuel - 5 * share];
  const foulPoints = o.foulPoints ?? 0;
  const totalAutoPoints = o.autoFuel + autoTowerPoints;
  const totalTeleopPoints = o.teleopFuel + endGameTowerPoints;
  return {
    adjustPoints: 0,
    autoTowerPoints,
    autoTowerRobot1: autoTower[0],
    autoTowerRobot2: autoTower[1],
    autoTowerRobot3: autoTower[2],
    endGameTowerPoints,
    endGameTowerRobot1: endTower[0],
    endGameTowerRobot2: endTower[1],
    endGameTowerRobot3: endTower[2],
    energizedAchieved: false,
    foulPoints,
    g206Penalty: false,
    hubScore: {
      autoCount: o.autoFuel,
      autoPoints: o.autoFuel,
      transitionCount: p[0],
      transitionPoints: p[0],
      shift1Count: p[1],
      shift1Points: p[1],
      shift2Count: p[2],
      shift2Points: p[2],
      shift3Count: p[3],
      shift3Points: p[3],
      shift4Count: p[4],
      shift4Points: p[4],
      endgameCount: p[5],
      endgamePoints: p[5],
      teleopCount: o.teleopFuel,
      teleopPoints: o.teleopFuel,
      totalCount: o.autoFuel + o.teleopFuel,
      totalPoints: o.autoFuel + o.teleopFuel,
      uncounted: 0,
    },
    majorFoulCount: o.majorFouls ?? 0,
    minorFoulCount: o.minorFouls ?? 0,
    rp: o.rp ?? 0,
    superchargedAchieved: false,
    totalAutoPoints,
    totalPoints: totalAutoPoints + totalTeleopPoints + foulPoints,
    totalTeleopPoints,
    totalTowerPoints: autoTowerPoints + endGameTowerPoints,
    traversalAchieved: false,
  };
}

type Breakdown = ReturnType<typeof breakdown2026>;
const frc = (teams: number[]) => teams.map((t) => `frc${t}`);

/** A TBA Match. Without breakdowns it's unplayed: scores -1, no actual_time. */
function match(o: {
  event?: string;
  level: "qm" | "sf" | "f";
  set?: number;
  num: number;
  red: number[];
  blue: number[];
  redBd?: Breakdown;
  blueBd?: Breakdown;
  time: number;
  actual?: number;
  videos?: { type: string; key: string }[];
  surrogates?: number[];
}) {
  const event = o.event ?? EVENT_KEY;
  const set = o.set ?? 1;
  const key = o.level === "qm" ? `${event}_qm${o.num}` : `${event}_${o.level}${set}m${o.num}`;
  const played = !!(o.redBd && o.blueBd);
  const red = played ? o.redBd!.totalPoints : -1;
  const blue = played ? o.blueBd!.totalPoints : -1;
  const surrogate = (teams: number[]) => frc((o.surrogates ?? []).filter((t) => teams.includes(t)));
  return {
    key,
    comp_level: o.level,
    set_number: set,
    match_number: o.num,
    event_key: event,
    alliances: {
      red: { score: red, team_keys: frc(o.red), surrogate_team_keys: surrogate(o.red), dq_team_keys: [] },
      blue: { score: blue, team_keys: frc(o.blue), surrogate_team_keys: surrogate(o.blue), dq_team_keys: [] },
    },
    winning_alliance: !played || red === blue ? "" : red > blue ? "red" : "blue",
    time: o.time,
    actual_time: played ? (o.actual ?? o.time) : null,
    predicted_time: o.time + 30,
    post_result_time: played ? (o.actual ?? o.time) + 240 : null,
    score_breakdown: played ? { red: o.redBd, blue: o.blueBd } : null,
    videos: o.videos ?? [],
  };
}

/** GET /event/2026tst */
export const rawEvent = {
  key: EVENT_KEY,
  name: "Steakout Test Regional",
  event_code: "tst",
  event_type: 0,
  district: null,
  city: "Baltimore",
  state_prov: "MD",
  country: "USA",
  start_date: "2026-03-19",
  end_date: "2026-03-21",
  year: 2026,
  short_name: "Steakout Test",
  event_type_string: "Regional",
  week: 3,
  address: "1 Test Way, Baltimore, MD 21201, USA",
  postal_code: "21201",
  gmaps_place_id: null,
  gmaps_url: null,
  lat: null,
  lng: null,
  location_name: "Test Arena",
  timezone: "America/New_York",
  website: null,
  first_event_id: null,
  first_event_code: "MDTST",
  webcasts: [
    { type: "youtube", channel: STREAM, date: "2026-03-20", file: null },
    { type: "twitch", channel: "firstinspires1", date: null, file: null },
  ],
  division_keys: [],
  parent_event_key: null,
  playoff_type: 10,
  playoff_type_string: "Double Elimination Bracket (8 Alliances)",
  remap_teams: null,
};

/** GET /event/2026tst/teams (full Team objects, in TBA's order, not sorted). */
export const rawTeams = [8592, 686, 1111, 4099, 2199, 5587].map((n) => ({
  key: `frc${n}`,
  team_number: n,
  nickname: n === 686 ? "Bovine Intervention" : `Fixture Team ${n}`,
  name: `Sponsor list for team ${n}`,
  school_name: "Test High School",
  city: "Baltimore",
  state_prov: "Maryland",
  country: "USA",
  address: null,
  postal_code: "21201",
  gmaps_place_id: null,
  gmaps_url: null,
  lat: null,
  lng: null,
  location_name: null,
  website: null,
  rookie_year: n === 686 ? 2001 : 2010,
  motto: null,
}));

const qm1 = match({
  level: "qm",
  num: 1,
  red: [686, 1111, 2199],
  blue: [4099, 5587, 8592],
  redBd: breakdown2026({ autoFuel: 12, teleopFuel: 60, autoTower: ["Level1", "None", "None"], endTower: ["Level3", "Level1", "None"], rp: 2 }),
  blueBd: breakdown2026({ autoFuel: 8, teleopFuel: 45, endTower: ["Level2", "None", "None"], rp: 0 }),
  time: T0,
  actual: T0 + 60,
  videos: [{ type: "youtube", key: QM1_CLIP }],
});

const qm2 = match({
  level: "qm",
  num: 2,
  red: [4099, 686, 5587],
  blue: [8592, 1111, 2199],
  redBd: breakdown2026({ autoFuel: 10, teleopFuel: 50, foulPoints: 15, majorFouls: 0, minorFouls: 0, rp: 1 }),
  blueBd: breakdown2026({ autoFuel: 14, teleopFuel: 70, endTower: ["Level1", "Level1", "Level1"], majorFouls: 1, minorFouls: 1, rp: 3 }),
  time: T0 + 480,
  actual: T0 + 600,
  videos: [{ type: "youtube", key: `${STREAM}?t=13276` }],
  surrogates: [5587],
});

const qm3 = match({
  level: "qm",
  num: 3,
  red: [1111, 4099, 8592],
  blue: [686, 2199, 5587],
  time: T0 + 960,
});

const sf1m1 = match({
  level: "sf",
  set: 1,
  num: 1,
  red: [686, 4099, 2199],
  blue: [1111, 8592, 5587],
  redBd: breakdown2026({ autoFuel: 20, teleopFuel: 90, endTower: ["Level3", "Level2", "Level1"] }),
  blueBd: breakdown2026({ autoFuel: 15, teleopFuel: 80, endTower: ["Level2", "Level2", "None"], foulPoints: 5 }),
  time: T0 + 86400,
  actual: T0 + 86520,
  videos: [{ type: "tba", key: "tba-internal-1" }],
});

/** GET /event/2026tst/matches, deliberately out of order. */
export const rawMatches = [sf1m1, qm3, qm1, qm2];

/** GET /event/2026tst/oprs */
export const rawOprs = {
  oprs: { frc686: 41.2, frc1111: 30.1, frc2199: 25.5, frc4099: 22.0, frc5587: 18.4, frc8592: 12.9 },
  dprs: { frc686: 20.0, frc1111: 21.5, frc2199: 19.0, frc4099: 25.2, frc5587: 23.3, frc8592: 26.1 },
  ccwms: { frc686: 21.2, frc1111: 8.6, frc2199: 6.5, frc4099: -3.2, frc5587: -4.9, frc8592: -13.2 },
};

/** GET /event/2026tst/rankings (Event_Ranking), rows out of order. */
export const rawRankings = {
  rankings: [
    { rank: 2, team_key: "frc1111", dq: 0, matches_played: 2, qual_average: null, extra_stats: [6], record: { wins: 1, losses: 1, ties: 0 }, sort_orders: [1.5, 90, 20, 0, 0, 0] },
    { rank: 1, team_key: "frc686", dq: 0, matches_played: 2, qual_average: null, extra_stats: [7], record: { wins: 1, losses: 1, ties: 0 }, sort_orders: [1.5, 102, 15, 0, 0, 0] },
    { rank: 3, team_key: "frc2199", dq: 0, matches_played: 2, qual_average: null, extra_stats: [5], record: null, sort_orders: [1.0, 80, 10, 0, 0, 0] },
  ],
  extra_stats_info: [{ name: "Total Ranking Points", precision: 0 }],
  sort_order_info: [
    { name: "Ranking Score", precision: 2 },
    { name: "Avg Match", precision: 2 },
    { name: "Avg Tower", precision: 2 },
    { name: "Avg Auto", precision: 2 },
    { name: "Unused", precision: 0 },
    { name: "Unused", precision: 0 },
  ],
};

/** GET https://api.statbotics.io/v3/team_events?event=2026tst&limit=200 */
export const rawStatbotics = [
  {
    team: 686,
    year: 2026,
    event: EVENT_KEY,
    team_name: "Bovine Intervention",
    event_name: "Steakout Test Regional",
    epa: {
      total_points: 48.3,
      unitless: 1712,
      norm: 1690,
      breakdown: { total_points: 48.3, auto_points: 14.1, teleop_points: 25.0, endgame_points: 9.2, auto_fuel: 9.0, rp_1: 0.4 },
      stats: { start: 40.1, pre_elim: 47.0, mean: 45.5, max: 49.9 },
    },
  },
  {
    team: 1111,
    year: 2026,
    event: EVENT_KEY,
    epa: { total_points: 31.0, breakdown: { total_points: 31.0, auto_points: null, teleop_points: 22.5, endgame_points: 3.0 } },
  },
  // Older v3 responses wrapped numbers as {mean, sd}.
  { team: 2199, year: 2026, event: EVENT_KEY, epa: { total_points: { mean: 22.4, sd: 6.1 } } },
  // Junk rows are skipped.
  { team: null, epa: { breakdown: { total_points: 5 } } },
  { team: 4099, epa: {} },
];

/** Event_Simple for a team's season list. */
export function eventSimple(key: string, name: string, start: string, end: string) {
  return {
    key,
    name,
    event_code: key.slice(4),
    event_type: 0,
    district: null,
    city: "Somewhere",
    state_prov: "MD",
    country: "USA",
    start_date: start,
    end_date: end,
    year: 2026,
  };
}

/** GET /events/2026/simple, out of order. */
export const rawEventsSimple = [
  eventSimple(EVENT_KEY, "Steakout Test Regional", "2026-03-19", "2026-03-21"),
  { ...eventSimple("2026cmptx", "Einstein Field", "2026-04-29", "2026-05-02"), event_type: 4, city: "Houston", state_prov: "TX" },
  { ...eventSimple(OTHER_EVENT_KEY, "Other Week 1 Event", "2026-03-05", "2026-03-07"), event_type: 1 },
];

/** A week-1 match 686 played before the test event, with a partner who isn't at it. */
const othQm5 = match({
  event: OTHER_EVENT_KEY,
  level: "qm",
  num: 5,
  red: [686, 9999, 1111],
  blue: [7777, 6666, 5555],
  redBd: breakdown2026({ autoFuel: 6, teleopFuel: 40 }),
  blueBd: breakdown2026({ autoFuel: 4, teleopFuel: 30, foulPoints: 10 }),
  time: T0 - 14 * 86400,
});

const allSeasonMatches = [...rawMatches, othQm5];
const has = (m: ReturnType<typeof match>, team: number) =>
  [...m.alliances.red.team_keys, ...m.alliances.blue.team_keys].includes(`frc${team}`);

/** Every TBA path the seasons download asks for, with its response. */
export function seasonRoutes(): Record<string, unknown> {
  const routes: Record<string, unknown> = { [`/event/${EVENT_KEY}/teams/keys`]: TEAMS.map((t) => `frc${t}`) };
  for (const team of TEAMS) {
    const events = [eventSimple(EVENT_KEY, "Steakout Test Regional", "2026-03-19", "2026-03-21")];
    if (allSeasonMatches.some((m) => m.event_key === OTHER_EVENT_KEY && has(m, team))) {
      events.unshift(eventSimple(OTHER_EVENT_KEY, "Other Week 1 Event", "2026-03-05", "2026-03-07"));
    }
    routes[`/team/frc${team}/events/2026/simple`] = events.reverse(); // not in date order
    routes[`/team/frc${team}/matches/2026`] = allSeasonMatches.filter((m) => has(m, team));
  }
  return routes;
}

/** Every TBA path the event download asks for, with its response. */
export function eventRoutes(): Record<string, unknown> {
  return {
    [`/event/${EVENT_KEY}`]: rawEvent,
    [`/event/${EVENT_KEY}/teams`]: rawTeams,
    [`/event/${EVENT_KEY}/matches`]: rawMatches,
    [`/event/${EVENT_KEY}/oprs`]: rawOprs,
    [`/event/${EVENT_KEY}/rankings`]: rawRankings,
  };
}

/** Thrown by fakeTba for a path it doesn't know, like TBA's 404. */
export class FakeNotFound extends Error {
  status = 404;
}

/**
 * A TbaGet that answers from `routes`. Records every path asked for and the
 * most requests that were in flight at once. `delayMs` keeps requests open
 * long enough to measure concurrency.
 */
export function fakeTba(routes: Record<string, unknown>, opts: { delayMs?: number; fail?: (path: string) => boolean } = {}) {
  const calls: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const get: TbaGet = async (path, o) => {
    calls.push(path);
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      await new Promise((r) => setTimeout(r, opts.delayMs ?? 0));
      if (opts.fail?.(path)) throw new Error(`fake failure for ${path}`);
      if (!(path in routes)) throw new FakeNotFound(o?.notFound ?? `no fixture for ${path}`);
      // A copy, like a fresh JSON response, so code can't change the fixture.
      return structuredClone(routes[path]);
    } finally {
      inFlight--;
    }
  };
  return {
    get,
    calls,
    get maxInFlight() {
      return maxInFlight;
    },
  };
}
