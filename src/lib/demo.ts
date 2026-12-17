/**
 * Demo mode: a made-up event with scouting data, for trying Steakout before
 * Supabase is set up. On only when NEXT_PUBLIC_DEMO=1 and there are no
 * Supabase keys, so it can never mix with real team data.
 *
 * Everything here is fiction: invented team numbers, names and results.
 */
import { game } from "@/game";
import { STATIONS, type Station } from "@/game/types";
import { db, setMeta, getMeta } from "./db";
import type { Assignment, Correction, Member, Note, PitReport, Report, Settings, Tap } from "./model";
import { isSupabaseConfigured } from "./supabase";
import type { EventBundle, TbaMatch, TbaTeam, TeamEpa, TeamSeason } from "./tba/types";

export const DEMO_EVENT = "2026demo";
const DEMO_VERSION = 3;
const USER_KEY = "steakout-demo-user";

export function isDemo(): boolean {
  return process.env.NEXT_PUBLIC_DEMO === "1" && !isSupabaseConfigured();
}

export const DEMO_MEMBERS: { id: string; name: string; role: Member["role"] }[] = [
  { id: "demo-lead", name: "Sam Rivera", role: "lead" },
  { id: "demo-scout-1", name: "Jordan Lee", role: "scout" },
  { id: "demo-scout-2", name: "Priya Shah", role: "scout" },
  { id: "demo-scout-3", name: "Marcus Hill", role: "scout" },
  { id: "demo-scout-4", name: "Lena Park", role: "scout" },
  { id: "demo-scout-5", name: "Kai Moreno", role: "scout" },
];

export function demoUserId(): string {
  if (typeof window === "undefined") return DEMO_MEMBERS[0].id;
  return localStorage.getItem(USER_KEY) ?? DEMO_MEMBERS[0].id;
}

/** Switch who the demo is signed in as, then reload. */
export function setDemoUser(id: string) {
  localStorage.setItem(USER_KEY, id);
  location.reload();
}

// ------------------------------------------------------------------ helpers

/** Small seeded random generator, so every device makes the same demo. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p: number) => next() < p,
    normal: (mean: number, sd: number) => {
      const u = 1 - next();
      const v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    pick: <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)],
    shuffle: <T,>(list: readonly T[]) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

const NAMES = [
  "Bolt Brigade", "Gear Goats", "Voltage Vultures", "Iron Orchard", "Circuit Breakers", "Torque Tide",
  "Sprocket Rockets", "Mech Moose", "Copper Comets", "Byte Bison", "Flux Foxes", "Rivet Raptors",
  "Static Storm", "Piston Pandas", "Quantum Quokkas", "Servo Sharks", "Pulse Pelicans", "Axle Otters",
  "Nova Nuts", "Cog Cobras", "Diode Dragons", "Ohm Owls", "Kilowatt Koalas", "Gyro Geckos",
  "Ampere Ants", "Delta Ducks", "Spark Sparrows", "Magnet Mantas", "Watt Wolves", "Hex Hornets",
  "Relay Ravens", "Tesla Turtles", "Lumen Lynx", "Vector Vipers", "Coil Coyotes",
];

interface Robot {
  team: number;
  autoFuel: number;
  teleopFuel: number;
  passes: number;
  autoClimb: number; // chance
  climb: [number, number, number, number]; // chance of ending at 0..3
  climbFail: number; // chance an attempt fails
  breakdown: number;
  defense: number;
}

interface Truth {
  autoFuel: number;
  autoClimb: boolean;
  teleopFuel: number;
  passes: number;
  misses: number;
  climb: number; // 0..3
  climbFailed: boolean;
  breakdownAt: number | null; // seconds
  recovered: boolean;
  defended: boolean;
  noShow: boolean;
}

const MATCH_SECONDS = 600; // 10 minutes between matches

// ------------------------------------------------------------------ build

function build() {
  const r = rng(686);
  const numbers = new Set<number>([686]);
  while (numbers.size < 36) numbers.add(r.int(1200, 10400));
  const teamNumbers = [...numbers].sort((a, b) => a - b);

  const teams: TbaTeam[] = teamNumbers.map((n, i) => ({
    key: `frc${n}`,
    team_number: n,
    nickname: n === 686 ? "Bovine Intervention" : NAMES[i % NAMES.length],
    city: "Demo City",
    state_prov: "MD",
    rookie_year: 2000 + (n % 26),
  }));

  const robots = new Map<number, Robot>();
  for (const n of teamNumbers) {
    const s = n === 686 ? 0.78 : Math.min(1, Math.max(0.15, r.normal(0.55, 0.22)));
    const l3 = s > 0.7 ? 0.55 * s : 0;
    const l2 = s > 0.45 ? 0.35 * s : 0.05;
    const l1 = 0.3;
    robots.set(n, {
      team: n,
      autoFuel: Math.round(s * 14),
      teleopFuel: Math.round(5 + s * 60),
      passes: Math.round((1 - s) * 6),
      autoClimb: s > 0.5 ? s * 0.7 : 0.05,
      climb: [Math.max(0, 1 - l1 - l2 - l3), l1, l2, l3],
      climbFail: 0.08 + (1 - s) * 0.25,
      breakdown: 0.05 + (1 - s) * 0.12,
      defense: s < 0.4 ? 0.35 : 0.05,
    });
  }

  const play = (robot: Robot): Truth => {
    const noShow = r.chance(0.01);
    let roll = r.next();
    let climb = 0;
    for (let lvl = 0; lvl < 4; lvl++) {
      roll -= robot.climb[lvl];
      if (roll <= 0) {
        climb = lvl;
        break;
      }
    }
    const climbFailed = climb > 0 && r.chance(robot.climbFail);
    const broke = r.chance(robot.breakdown);
    const breakdownAt = broke ? r.int(25, 140) : null;
    const recovered = broke && r.chance(0.5);
    const share = broke && !recovered ? (breakdownAt! - 33) / 100 : 1;
    return {
      noShow,
      autoFuel: noShow ? 0 : Math.max(0, Math.round(r.normal(robot.autoFuel, 2.5))),
      autoClimb: !noShow && r.chance(robot.autoClimb),
      teleopFuel: noShow ? 0 : Math.max(0, Math.round(r.normal(robot.teleopFuel, 9) * Math.max(0, share))),
      passes: noShow ? 0 : Math.max(0, Math.round(r.normal(robot.passes, 1.5))),
      misses: noShow ? 0 : Math.max(0, Math.round(r.normal(2, 1.3))),
      climb: noShow || climbFailed || (broke && !recovered) ? 0 : climb,
      climbFailed: !noShow && climbFailed,
      breakdownAt,
      recovered,
      defended: !noShow && r.chance(robot.defense),
    };
  };

  // Schedule: 10 rounds, every team once per round.
  const start = Date.UTC(2026, 2, 21, 13, 0) / 1000;
  const matches: TbaMatch[] = [];
  const truths = new Map<string, Truth>(); // `${matchKey}:${team}`
  const PLAYED = 42;
  for (let round = 0; round < 10; round++) {
    const order = r.shuffle(teamNumbers);
    for (let m = 0; m < 6; m++) {
      const num = round * 6 + m + 1;
      const key = `${DEMO_EVENT}_qm${num}`;
      const six = order.slice(m * 6, m * 6 + 6);
      const time = start + (num - 1) * MATCH_SECONDS;
      const played = num <= PLAYED;
      const alliance = (list: number[]) => ({ score: -1, team_keys: list.map((t) => `frc${t}`) });
      const match: TbaMatch = {
        key,
        comp_level: "qm",
        set_number: 1,
        match_number: num,
        event_key: DEMO_EVENT,
        alliances: { red: alliance(six.slice(0, 3)), blue: alliance(six.slice(3)) },
        winning_alliance: "",
        time,
        predicted_time: time,
        actual_time: played ? time + r.int(0, 120) : null,
        score_breakdown: null,
        videos: [],
      };
      if (played) {
        const breakdown: Record<"red" | "blue", Record<string, unknown>> = { red: {}, blue: {} };
        for (const color of ["red", "blue"] as const) {
          const list = color === "red" ? six.slice(0, 3) : six.slice(3);
          let auto = 0;
          let teleop = 0;
          let tower = 0;
          const b: Record<string, unknown> = {};
          list.forEach((team, i) => {
            const t = play(robots.get(team)!);
            truths.set(`${key}:${team}`, t);
            auto += t.autoFuel;
            teleop += t.teleopFuel;
            tower += (t.autoClimb ? 15 : 0) + t.climb * 10;
            b[`autoTowerRobot${i + 1}`] = t.autoClimb ? "Level1" : "None";
            b[`endGameTowerRobot${i + 1}`] = t.climb ? `Level${t.climb}` : "None";
          });
          const fouls = r.chance(0.3) ? r.pick([5, 5, 10, 15]) : 0;
          b.hubScore = { autoCount: auto, teleopCount: teleop, totalCount: auto + teleop };
          b.foulPoints = fouls;
          b.totalPoints = auto + teleop + tower + fouls;
          breakdown[color] = b;
          match.alliances[color].score = b.totalPoints as number;
        }
        match.score_breakdown = breakdown;
        const { red, blue } = match.alliances;
        match.winning_alliance = red.score > blue.score ? "red" : blue.score > red.score ? "blue" : "";
      }
      matches.push(match);
    }
  }

  return { r, teams, teamNumbers, robots, matches, truths, PLAYED, start };
}

/** What a scout would have tapped, with a little human error. */
function scoutTaps(r: ReturnType<typeof rng>, t: Truth, sloppy: number): Tap[] {
  const taps: Tap[] = [];
  const at = (s: number) => Math.round(s * 10);
  const spot = () => ({ x: r.int(60, 230), y: r.int(120, 880) });
  const fuel = (count: number, from: number, to: number) => {
    let left = count;
    const volleys: number[] = [];
    while (left >= 5) {
      volleys.push(5);
      left -= 5;
    }
    for (; left > 0; left--) volleys.push(1);
    const times = volleys.map(() => r.next() * (to - from) + from).sort((a, b) => a - b);
    // Like the iPad app: the scout taps the field where the robot shoots from, then counts fuel.
    volleys.forEach((v, i) => {
      if (i === 0 || r.next() < 0.45) taps.push({ t: at(Math.max(from, times[i] - 0.8)), c: "SP", ...spot() });
      taps.push({ t: at(times[i]), c: v === 5 ? "F5" : "F1" });
    });
  };
  const off = (n: number, sd: number) => Math.max(0, Math.round(n + r.normal(0, sd * sloppy)));

  fuel(off(t.autoFuel, 1), 2, 17);
  if (t.autoClimb) taps.push({ t: at(r.int(170, 195) / 10), c: "AC" });
  const end = t.breakdownAt && !t.recovered ? t.breakdownAt : 132;
  fuel(off(t.teleopFuel, 4), 34, Math.max(35, end));
  for (let i = 0; i < off(t.misses, 0.5); i++) taps.push({ t: at(r.int(34, Math.max(35, end))), c: "FM" });
  for (let i = 0; i < t.passes; i++) taps.push({ t: at(r.int(40, 130)), c: "PS" });
  if (t.defended) {
    const s = r.int(55, 80);
    taps.push({ t: at(s), c: "DF" }, { t: at(s + r.int(15, 35)), c: "DF" });
  }
  if (t.breakdownAt) {
    taps.push({ t: at(t.breakdownAt), c: r.pick(["BD", "BD", "TP", "DD"]) });
    if (t.recovered) taps.push({ t: at(t.breakdownAt + r.int(6, 20)), c: "RC" });
  }
  if (t.climb) taps.push({ t: at(r.int(145, 158)), c: `E${t.climb}` });
  else if (t.climbFailed) taps.push({ t: at(r.int(150, 160)), c: "EF" });
  // An undone tap now and then, like a real scout.
  if (r.chance(0.2)) taps.push({ t: at(r.int(40, 120)), c: "F5", u: 1, ...spot() });
  return taps.sort((a, b) => a.t - b.t);
}

export async function seedDemo(force = false) {
  if (!force && (await getMeta<number>("demoSeed")) === DEMO_VERSION) return;
  const { r, teams, teamNumbers, robots, matches, truths, PLAYED, start } = build();
  const now = Date.now();
  const base = { updatedAt: now, deletedAt: null, dirty: 0 as const };
  const scouts = DEMO_MEMBERS;

  const members: Member[] = scouts.map((m, i) => ({
    id: m.id,
    name: m.name,
    role: m.role,
    via: "code",
    avatarUrl: null,
    removedAt: null,
    createdAt: now - (10 - i) * 86_400_000,
    updatedAt: now,
    deletedAt: null,
  }));

  const reports: Report[] = [];
  const corrections: Correction[] = [];
  for (const m of matches.slice(0, PLAYED)) {
    const six = [...m.alliances.red.team_keys, ...m.alliances.blue.team_keys].map((k) => Number(k.slice(3)));
    six.forEach((team, i) => {
      if (r.chance(0.06)) return; // nobody scouted this robot
      const station = STATIONS[i] as Station;
      const truth = truths.get(`${m.key}:${team}`)!;
      const scoutsHere = r.chance(0.12) ? 2 : 1;
      for (let s = 0; s < scoutsHere; s++) {
        const who = scouts[(m.match_number + i + s * 3) % scouts.length];
        const startedAt = (m.actual_time ?? start) * 1000;
        const sloppy = who.id === "demo-scout-4" ? 2.5 : 1;
        reports.push({
          id: `demo-r-${m.match_number}-${station}-${s}`,
          updatedAt: now,
          deletedAt: null,
          eventKey: DEMO_EVENT,
          matchKey: m.key,
          team,
          station,
          scoutId: who.id,
          scoutName: who.name,
          deviceId: `demo-device-${who.id}`,
          game: game.key,
          startedAt,
          taps: truth.noShow ? [] : scoutTaps(r, truth, sloppy),
          fields: {
            startPos: { x: r.int(40, 200), y: r.int(100, 900) },
            driving: Math.min(5, Math.max(1, Math.round(r.normal(robots.get(team)!.teleopFuel / 16, 0.8)))),
            notes: truth.breakdownAt
              ? r.pick(["Lost comms for a bit", "Stopped moving near the hub", "Tipped on the bump"])
              : r.chance(0.15)
                ? r.pick(["Fast cycles from the depot", "Struggled to line up", "Played great defense", "Drops fuel a lot"])
                : "",
          },
          noShow: truth.noShow,
          createdAt: startedAt,
          submittedAt: startedAt + 170_000,
        });
      }
    });
  }
  // One report the head scout already threw out.
  const bad = reports[17];
  corrections.push({
    id: "demo-c-1",
    updatedAt: now,
    deletedAt: null,
    eventKey: DEMO_EVENT,
    targetId: bad.id,
    kind: "discard",
    value: null,
    note: "Scouted the wrong robot",
    byId: "demo-lead",
    byName: "Sam Rivera",
    createdAt: now - 3_600_000,
  } as Correction);

  const pit: PitReport[] = teamNumbers
    .filter((_, i) => i % 4 !== 3)
    .map((team, i) => {
      const robot = robots.get(team)!;
      const best = robot.climb[3] > 0 ? 3 : robot.climb[2] > 0.1 ? 2 : 1;
      return {
        id: `demo-p-${team}`,
        updatedAt: now,
        deletedAt: null,
        eventKey: DEMO_EVENT,
        team,
        scoutId: scouts[i % scouts.length].id,
        scoutName: scouts[i % scouts.length].name,
        fields: {
          drivetrain: r.pick(["swerve", "swerve", "swerve", "tank", "mecanum"]),
          trench: r.chance(0.7),
          bump: r.chance(0.6),
          intake: r.chance(0.8) ? ["floor", "outpost"] : ["outpost"],
          shooter: r.pick(["turret", "fixed", "fixed"]),
          // Teams tend to round up.
          autoFuelClaim: Math.round(robot.autoFuel * r.pick([1, 1.2, 1.5])) || 3,
          autoClimbClaim: robot.autoClimb > 0.3 || r.chance(0.2),
          teleopFuelClaim: Math.round(robot.teleopFuel * r.pick([1, 1.1, 1.4])),
          climbClaim: String(r.chance(0.25) ? Math.min(3, best + 1) : best),
          passClaim: robot.passes > 2,
          issues: r.chance(0.3) ? r.pick(["Swapped a swerve module this morning", "Intake belt slips", "Battery brownouts in practice"]) : "",
          notes: "",
        },
        createdAt: start * 1000 - 3_600_000,
      };
    });

  const noteBodies = [
    "Driver is calm under defense",
    "Ask them about their new auto before eliminations",
    "Bumpers came loose twice",
    "Great alliance partner, communicates well",
  ];
  const notes: Note[] = teamNumbers.slice(0, 8).map((team, i) => ({
    id: `demo-n-${team}`,
    updatedAt: now,
    deletedAt: null,
    eventKey: DEMO_EVENT,
    kind: "team",
    team,
    matchKey: null,
    reportId: null,
    body: noteBodies[i % noteBodies.length],
    authorId: scouts[i % scouts.length].id,
    authorName: scouts[i % scouts.length].name,
    resolvedAt: null,
    createdAt: now - i * 600_000,
  }));

  const assignments: Assignment[] = [];
  for (const m of matches.slice(PLAYED)) {
    STATIONS.forEach((station, i) => {
      const who = scouts[(m.match_number + i) % scouts.length];
      assignments.push({
        id: `demo-a-${m.match_number}-${station}`,
        updatedAt: now,
        deletedAt: null,
        eventKey: DEMO_EVENT,
        matchKey: m.key,
        station,
        scoutId: who.id,
        setBy: "demo-lead",
      });
    });
  }

  // EPA, OPR and rankings from the made-up robots.
  const epa: Record<number, TeamEpa> = {};
  const oprs: Record<string, number> = {};
  const ccwms: Record<string, number> = {};
  const dprs: Record<string, number> = {};
  for (const [team, robot] of robots) {
    const endgame = robot.climb[1] * 10 + robot.climb[2] * 20 + robot.climb[3] * 30;
    const auto = robot.autoFuel + robot.autoClimb * 15;
    const total = auto + robot.teleopFuel + endgame;
    epa[team] = { team, total: +total.toFixed(1), auto: +auto.toFixed(1), teleop: robot.teleopFuel, endgame: +endgame.toFixed(1), source: "statbotics" };
    oprs[`frc${team}`] = +(total + r.normal(0, 6)).toFixed(2);
    ccwms[`frc${team}`] = +r.normal((total - 50) / 2, 8).toFixed(2);
    dprs[`frc${team}`] = +r.normal(45, 10).toFixed(2);
  }
  const record = new Map(teamNumbers.map((n) => [n, { wins: 0, losses: 0, ties: 0 }]));
  for (const m of matches.slice(0, PLAYED)) {
    for (const color of ["red", "blue"] as const) {
      for (const k of m.alliances[color].team_keys) {
        const rec = record.get(Number(k.slice(3)))!;
        if (!m.winning_alliance) rec.ties++;
        else if (m.winning_alliance === color) rec.wins++;
        else rec.losses++;
      }
    }
  }
  const rankings = [...record]
    .sort((a, b) => b[1].wins - a[1].wins || oprs[`frc${b[0]}`] - oprs[`frc${a[0]}`])
    .map(([team, rec], i) => ({ rank: i + 1, team_key: `frc${team}`, record: rec, matches_played: rec.wins + rec.losses + rec.ties }));

  const event = {
    key: DEMO_EVENT,
    name: "Demo Regional",
    short_name: "Demo",
    event_code: "demo",
    event_type: 0,
    start_date: "2026-03-20",
    end_date: "2026-03-22",
    year: 2026,
    city: "Demo City",
    state_prov: "MD",
    timezone: "America/New_York",
  };
  const bundle: EventBundle = {
    key: DEMO_EVENT,
    event,
    teams,
    matches,
    oprs: { oprs, dprs, ccwms },
    rankings,
    epa,
    fetched: { tba: now - 4 * 60_000, statbotics: now - 4 * 60_000 },
  };
  const seasons: TeamSeason[] = teamNumbers.map((team) => ({
    team,
    year: 2026,
    events: [event],
    matches: matches.filter((m) => [...m.alliances.red.team_keys, ...m.alliances.blue.team_keys].includes(`frc${team}`)),
    fetchedAt: now,
  }));
  const settings: Settings = { id: "team", eventKey: DEMO_EVENT, eventName: event.name, updatedBy: "demo-lead", updatedAt: now, deletedAt: null };

  const tables = [db.members, db.reports, db.corrections, db.pit, db.notes, db.assignments, db.events, db.seasons, db.settings, db.checkins];
  await db.transaction("rw", tables, async () => {
    await Promise.all(tables.map((t) => t.clear()));
    await db.members.bulkPut(members.map((m) => ({ ...m, dirty: 0 as const })));
    await db.reports.bulkPut(reports.map((x) => ({ ...x, dirty: 0 as const })));
    await db.corrections.bulkPut(corrections.map((x) => ({ ...x, dirty: 0 as const })));
    await db.pit.bulkPut(pit.map((x) => ({ ...x, dirty: 0 as const })));
    await db.notes.bulkPut(notes.map((x) => ({ ...x, dirty: 0 as const })));
    await db.assignments.bulkPut(assignments.map((x) => ({ ...x, dirty: 0 as const })));
    await db.events.put(bundle);
    await db.seasons.bulkPut(seasons);
    await db.settings.put({ ...settings, ...base });
    await db.checkins.bulkPut(scouts.map((m) => ({
      id: `${DEMO_EVENT}:${m.id}`, eventKey: DEMO_EVENT, scoutId: m.id, present: true,
      updatedAt: now, deletedAt: null, dirty: 0 as const,
    })));
  });
  await setMeta("demoSeed", DEMO_VERSION);
}

/** Wipe everything on this device and make the demo again. */
export async function resetDemo() {
  await Promise.all(db.tables.map((t) => t.clear()));
  await seedDemo(true);
  location.reload();
}
