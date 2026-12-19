/**
 * Demo mode: Battle o' Baltimore 2026 with made-up scouting data, for trying Steakout before
 * Supabase is set up. On only when NEXT_PUBLIC_DEMO=1 and there are no Supabase keys, so it
 * can never mix with real team data.
 *
 * Real (saved from TBA by scripts/demo-snapshot.mjs): teams, schedule, scores, climbs, videos,
 * OPRs. Made up: how each alliance's fuel splits between its robots, every scouting report, pit
 * answer and note, and the scouts. The event runs under its own key (DEMO_EVENT), so a real
 * download of the same event never looks like the demo. Quals after PLAYED show as upcoming.
 */
import { game } from "@/game";
import { STATIONS, type Station } from "@/game/types";
import { db, setMeta, getMeta } from "./db";
import type { Assignment, Correction, Member, Note, PitReport, Report, Settings, Tap } from "./model";
import { computeEpa } from "./epa";
import { isSupabaseConfigured } from "./supabase";
import type { EventBundle, TbaMatch, TbaTeam, TeamEpa, TeamSeason } from "./tba/types";

export const DEMO_EVENT = "2026demo";
const DEMO_VERSION = 6;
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

interface Snapshot {
  source: string;
  event: EventBundle["event"];
  teams: TbaTeam[];
  matches: TbaMatch[];
  oprs: { oprs: Record<string, number>; dprs: Record<string, number>; ccwms: Record<string, number> };
}

/** What a team tends to do, worked out from its matches: drives pit claims and ratings. */
interface Profile {
  autoFuel: number;
  teleopFuel: number;
  passes: number;
  autoClimb: number; // rate
  best: number; // best climb level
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

/** Quals 1..PLAYED have happened; the rest are upcoming, so Home and alerts have a next match. */
const PLAYED = 18;
const levelOf = (v: unknown): number => (v === "Level1" ? 1 : v === "Level2" ? 2 : v === "Level3" ? 3 : 0);

/** Split an alliance total between its robots by weight, in whole numbers that add up. */
function split(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    out[i]++;
  }
  return out;
}

// ------------------------------------------------------------------ build

function build(snap: Snapshot) {
  const r = rng(686);
  const teams = snap.teams;
  const teamNumbers = teams.map((t) => t.team_number);
  const opr = (team: number) => snap.oprs.oprs[`frc${team}`] ?? 20;
  const rekey = (k: string) => k.replace(/^[^_]+_/, `${DEMO_EVENT}_`);

  const truths = new Map<string, Truth>(); // `${matchKey}:${team}`
  const matches: TbaMatch[] = snap.matches.map((real) => {
    const played = real.match_number <= PLAYED && real.score_breakdown != null;
    const key = rekey(real.key);
    const match: TbaMatch = {
      ...real,
      key,
      event_key: DEMO_EVENT,
      alliances: {
        red: { ...real.alliances.red, score: played ? real.alliances.red.score : -1 },
        blue: { ...real.alliances.blue, score: played ? real.alliances.blue.score : -1 },
      },
      winning_alliance: played ? real.winning_alliance : "",
      actual_time: played ? real.actual_time : null,
      score_breakdown: played ? real.score_breakdown : null,
      videos: played ? real.videos : [],
    };
    if (!played) return match;
    for (const color of ["red", "blue"] as const) {
      const b = (real.score_breakdown![color] ?? {}) as Record<string, unknown>;
      const hub = (b.hubScore ?? {}) as Record<string, number | undefined>;
      const list = real.alliances[color].team_keys.map((k) => Number(k.slice(3)));
      // Better teams (by OPR) take more of the alliance's fuel, with some match-to-match swing.
      const weights = () => list.map((t) => Math.max(3, opr(t)) * Math.max(0.3, r.normal(1, 0.3)));
      const autoFuel = split(hub.autoCount ?? 0, weights());
      const teleopFuel = split(hub.teleopCount ?? 0, weights());
      list.forEach((team, i) => {
        const climb = levelOf(b[`endGameTowerRobot${i + 1}`]);
        const broke = r.chance(0.04);
        const breakdownAt = broke ? r.int(60, 125) : null;
        truths.set(`${key}:${team}`, {
          noShow: false,
          autoFuel: autoFuel[i],
          autoClimb: levelOf(b[`autoTowerRobot${i + 1}`]) > 0,
          teleopFuel: teleopFuel[i],
          passes: Math.max(0, Math.round(r.normal(opr(team) < 25 ? 3 : 1, 1.2))),
          misses: Math.max(0, Math.round(r.normal(2, 1.3))),
          climb,
          climbFailed: climb === 0 && r.chance(0.15),
          breakdownAt,
          recovered: broke,
          defended: r.chance(opr(team) < 15 ? 0.3 : 0.05),
        });
      });
    }
    return match;
  });

  // Each team's tendencies, from its played matches.
  const profiles = new Map<number, Profile>();
  for (const team of teamNumbers) {
    const mine = matches.filter((m) => truths.has(`${m.key}:${team}`)).map((m) => truths.get(`${m.key}:${team}`)!);
    const avg = (f: (t: Truth) => number) => (mine.length ? mine.reduce((s, t) => s + f(t), 0) / mine.length : 0);
    profiles.set(team, {
      autoFuel: avg((t) => t.autoFuel),
      teleopFuel: avg((t) => t.teleopFuel),
      passes: avg((t) => t.passes),
      autoClimb: avg((t) => Number(t.autoClimb)),
      best: Math.max(0, ...mine.map((t) => t.climb)),
    });
  }

  const start = matches[0]?.time ?? Math.floor(Date.now() / 1000);
  return { r, teams, teamNumbers, profiles, matches, truths, start };
}

/** What a scout would have tapped, with a little human error. */
function scoutTaps(r: ReturnType<typeof rng>, t: Truth, sloppy: number): Tap[] {
  const taps: Tap[] = [];
  const at = (s: number) => Math.round(s * 10);
  const spot = () => ({ x: r.int(60, 230), y: r.int(120, 880) });
  const fuel = (count: number, from: number, to: number) => {
    // Bursts of about 6 to 10 fuel. The scout holds Shooting for each, at 2.5 to 4.5 fuel a second.
    const bursts = count > 0 ? Math.max(1, Math.round(count / (6 + r.next() * 4))) : 0;
    const rate = 2.5 + r.next() * 2;
    const times = Array.from({ length: bursts }, () => r.next() * (to - from) + from).sort((a, b) => a - b);
    // Like the iPad app: the scout taps the field where the robot shoots from, then holds Shooting.
    times.forEach((time, i) => {
      if (i === 0 || r.next() < 0.45) taps.push({ t: at(Math.max(from, time - 0.8)), c: "SP", ...spot() });
      taps.push({ t: at(time), c: "SV", d: Math.max(5, Math.round(((count / bursts) / rate) * 10)) });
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
  if (r.chance(0.2)) taps.push({ t: at(r.int(40, 120)), c: "SV", u: 1 });
  return taps.sort((a, b) => a.t - b.t);
}

export async function seedDemo(force = false) {
  if (!force && (await getMeta<number>("demoSeed")) === DEMO_VERSION) return;
  const snap = (await import("./demo-data/event.json")).default as unknown as Snapshot;
  const { r, teams, teamNumbers, profiles, matches, truths, start } = build(snap);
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
            driving: Math.min(5, Math.max(1, Math.round(r.normal(1 + profiles.get(team)!.teleopFuel / 12, 0.8)))),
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
      const robot = profiles.get(team)!;
      const best = Math.max(1, robot.best);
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
          autoFuelClaim: Math.round(robot.autoFuel * r.pick([1, 1.2, 1.5])) || 2,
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

  // OPRs are TBA's; EPA is Steakout's own estimate from the played matches (Statbotics is off until 2027).
  const played = matches.filter((m) => m.score_breakdown != null);
  const epa: Record<number, TeamEpa> = computeEpa(played, { teams: teamNumbers });
  const { oprs, dprs, ccwms } = snap.oprs;
  const record = new Map(teamNumbers.map((n) => [n, { wins: 0, losses: 0, ties: 0 }]));
  for (const m of played) {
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
    .sort((a, b) => b[1].wins - a[1].wins || (oprs[`frc${b[0]}`] ?? 0) - (oprs[`frc${a[0]}`] ?? 0))
    .map(([team, rec], i) => ({ rank: i + 1, team_key: `frc${team}`, record: rec, matches_played: rec.wins + rec.losses + rec.ties }));

  const event = { ...snap.event, key: DEMO_EVENT, name: `${snap.event.name} (demo)`, short_name: `${snap.event.short_name} demo` };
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
