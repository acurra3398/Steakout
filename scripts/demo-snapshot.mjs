#!/usr/bin/env node
/**
 * Saves a real event from The Blue Alliance for demo mode, so the public demo needs no API key.
 *
 *   TBA_KEY=... node scripts/demo-snapshot.mjs [eventKey]      (default 2026mdbob)
 *
 * Writes src/lib/demo-data/event.json: the event, teams, quals with scores and videos, and OPRs.
 * Only what the app reads is kept. TBA data is public; the key itself never leaves this machine.
 */
import { mkdir, writeFile } from "node:fs/promises";

const eventKey = process.argv[2] ?? "2026mdbob";
const key = process.env.TBA_KEY;
if (!key) {
  console.error("Set TBA_KEY (it's in .env.local).");
  process.exit(1);
}

async function tba(path) {
  const res = await fetch(`https://www.thebluealliance.com/api/v3${path}`, { headers: { "X-TBA-Auth-Key": key } });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

const BREAKDOWN_KEYS = [
  "totalPoints", "foulPoints", "adjustPoints", "totalAutoPoints", "totalTeleopPoints", "totalTowerPoints",
  "autoTowerRobot1", "autoTowerRobot2", "autoTowerRobot3",
  "endGameTowerRobot1", "endGameTowerRobot2", "endGameTowerRobot3",
];
const HUB_KEYS = ["autoCount", "transitionCount", "shift1Count", "shift2Count", "shift3Count", "shift4Count", "endgameCount", "teleopCount", "totalCount"];

function trimBreakdown(b) {
  if (!b) return null;
  const out = {};
  for (const color of ["red", "blue"]) {
    const side = b[color] ?? {};
    const keep = {};
    for (const k of BREAKDOWN_KEYS) if (k in side) keep[k] = side[k];
    if (side.hubScore) keep.hubScore = Object.fromEntries(HUB_KEYS.filter((k) => k in side.hubScore).map((k) => [k, side.hubScore[k]]));
    out[color] = keep;
  }
  return out;
}

const [event, teams, matches, oprs] = await Promise.all([
  tba(`/event/${eventKey}`),
  tba(`/event/${eventKey}/teams`),
  tba(`/event/${eventKey}/matches`),
  tba(`/event/${eventKey}/oprs`),
]);

const quals = matches
  .filter((m) => m.comp_level === "qm")
  .sort((a, b) => a.match_number - b.match_number)
  .map((m) => ({
    key: m.key,
    comp_level: m.comp_level,
    set_number: m.set_number,
    match_number: m.match_number,
    event_key: m.event_key,
    alliances: {
      red: { score: m.alliances.red.score, team_keys: m.alliances.red.team_keys },
      blue: { score: m.alliances.blue.score, team_keys: m.alliances.blue.team_keys },
    },
    winning_alliance: m.winning_alliance,
    time: m.time,
    predicted_time: m.predicted_time,
    actual_time: m.actual_time,
    score_breakdown: trimBreakdown(m.score_breakdown),
    videos: (m.videos ?? []).filter((v) => v.type === "youtube"),
  }));

const out = {
  source: `The Blue Alliance, ${eventKey}, saved ${new Date().toISOString().slice(0, 10)}`,
  event: {
    key: event.key, name: event.name, short_name: event.short_name, event_code: event.event_code,
    event_type: event.event_type, start_date: event.start_date, end_date: event.end_date, year: event.year,
    city: event.city, state_prov: event.state_prov, timezone: event.timezone,
  },
  teams: teams
    .map((t) => ({ key: t.key, team_number: t.team_number, nickname: t.nickname, city: t.city, state_prov: t.state_prov, rookie_year: t.rookie_year }))
    .sort((a, b) => a.team_number - b.team_number),
  matches: quals,
  oprs: { oprs: oprs?.oprs ?? {}, dprs: oprs?.dprs ?? {}, ccwms: oprs?.ccwms ?? {} },
};

await mkdir(new URL("../src/lib/demo-data/", import.meta.url), { recursive: true });
await writeFile(new URL("../src/lib/demo-data/event.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(`Saved ${out.event.name}: ${out.teams.length} teams, ${quals.length} quals, ${quals.filter((m) => m.videos.length).length} with video`);
