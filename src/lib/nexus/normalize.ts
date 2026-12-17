import { matchLabel } from "@/lib/format";
import { parseRawStatus, type NexusMatch, type NexusRawMatch, type NexusStatus } from "./types";

export type NexusLevel = "practice" | "qualification" | "playoff" | "final";

const LABEL_RE = /^(practice|qualification|playoff|final)\s+(\d+)(\s+replay(?:\s+\d+)?)?$/i;

/** "Qualification 24 Replay" → { level: "qualification", n: 24, replay: true }. Null for labels we don't know. */
export function parseNexusLabel(label: string): { level: NexusLevel; n: number; replay: boolean } | null {
  const m = LABEL_RE.exec(label.trim().replace(/\s+/g, " "));
  if (!m) return null;
  return { level: m[1].toLowerCase() as NexusLevel, n: Number(m[2]), replay: Boolean(m[3]) };
}

/**
 * The TBA match key for a Nexus label. A replay maps to the same match.
 * Qualification N → qmN, Playoff N → sfNm1 (double elimination), Final N → f1mN.
 * Practice has no TBA match.
 */
export function nexusMatchKey(tbaEventKey: string, label: string): string | null {
  const p = parseNexusLabel(label);
  if (!p) return null;
  switch (p.level) {
    case "qualification":
      return `${tbaEventKey}_qm${p.n}`;
    case "playoff":
      return `${tbaEventKey}_sf${p.n}m1`;
    case "final":
      return `${tbaEventKey}_f1m${p.n}`;
    case "practice":
      return null;
  }
}

/** "Qualification 24" → "Q24", "Practice 4" → "P4", "Playoff 8 Replay" → "SF8 replay". */
export function nexusShortLabel(label: string): string {
  const p = parseNexusLabel(label);
  if (!p) return label;
  const base = p.level === "practice" ? `P${p.n}` : matchLabel(nexusMatchKey("x", label) ?? "");
  return p.replay ? `${base} replay` : base;
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const teamList = (list: NexusRawMatch["redTeams"]) =>
  (list ?? []).map((t) => (t == null ? "" : String(t).trim())).filter(Boolean);

function normalizeMatch(m: NexusRawMatch, tbaEventKey: string): NexusMatch {
  const parsed = parseNexusLabel(m.label);
  return {
    label: m.label,
    matchKey: nexusMatchKey(tbaEventKey, m.label),
    short: nexusShortLabel(m.label),
    status: m.status?.trim() || null,
    red: teamList(m.redTeams),
    blue: teamList(m.blueTeams),
    times: {
      queue: num(m.times?.estimatedQueueTime),
      onDeck: num(m.times?.estimatedOnDeckTime),
      onField: num(m.times?.estimatedOnFieldTime),
      start: num(m.times?.estimatedStartTime),
      queuedAt: num(m.times?.actualQueueTime),
    },
    replay: Boolean(parsed?.replay || m.replayOf),
  };
}

/**
 * A Nexus live status (raw API or webhook body) in Steakout's shape, with TBA
 * match keys made from `tbaEventKey`. Null when the body isn't a live status.
 */
export function normalizeStatus(body: unknown, tbaEventKey: string): NexusStatus | null {
  const raw = parseRawStatus(body);
  if (!raw) return null;
  const nowQueuing = raw.nowQueuing?.trim() || null;
  return {
    eventKey: raw.eventKey,
    tbaEventKey,
    dataAsOf: raw.dataAsOfTime,
    nowQueuing,
    nowQueuingShort: nowQueuing ? nexusShortLabel(nowQueuing) : null,
    nowQueuingKey: nowQueuing ? nexusMatchKey(tbaEventKey, nowQueuing) : null,
    matches: raw.matches.map((m) => normalizeMatch(m, tbaEventKey)),
  };
}

/**
 * One Nexus match per TBA key. When a match is replayed, the replay is the one
 * still to come, so it wins over the original; otherwise the later entry wins.
 */
export function matchesByKey(status: NexusStatus): Map<string, NexusMatch> {
  const map = new Map<string, NexusMatch>();
  for (const m of status.matches) {
    if (!m.matchKey) continue;
    const had = map.get(m.matchKey);
    if (had && had.replay && !m.replay) continue;
    map.set(m.matchKey, m);
  }
  return map;
}

/** The team at a station ("blue3") in a Nexus match, or null if Nexus doesn't say. */
export function nexusTeamAt(m: NexusMatch, station: string): string | null {
  const list = station.startsWith("red") ? m.red : m.blue;
  return list[Number(station.at(-1)) - 1] ?? null;
}
