/**
 * Alliance selection, as TBA and FRC Nexus publish it, and the automatic
 * cross-off on the pick list. Pure functions: no React, no Dexie, no fetch.
 *
 * An alliance is its team numbers in pick order: captain first. Alliances are
 * in seed order, so alliances[2] is alliance 3. During selection the lists fill
 * in one team at a time; a slot nobody has filled yet is simply missing.
 */

/** Alliances in seed order, each a list of team numbers, captain first. */
export type Alliances = number[][];

export type AllianceSource = "nexus" | "tba";

/** What the server routes answer. `alliances` is null when nothing is published yet. */
export interface AlliancesResponse {
  alliances: Alliances | null;
  error: string | null;
}

/** Kept on the device per event: the last alliances we saw, and where from. */
export interface StoredAlliances {
  eventKey: string;
  /** Null: we asked and nobody has published any yet. */
  source: AllianceSource | null;
  alliances: Alliances;
  /** When this phone last heard from the server (or the demo). */
  checkedAt: number;
}

/** "254", 254, "frc254", "254B" -> 254. Anything else -> null. */
export function teamNumberOf(v: unknown): number | null {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 ? v : null;
  if (typeof v !== "string") return null;
  const m = /^(?:frc)?(\d{1,5})[A-Z]?$/i.exec(v.trim());
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Drops empty slots and repeats; null when no alliance has a team yet. */
function tidy(lists: (number | null)[][]): Alliances | null {
  const seen = new Set<number>();
  const out = lists.map((list) =>
    list.filter((t): t is number => {
      if (t === null || seen.has(t)) return false;
      seen.add(t);
      return true;
    }),
  );
  return seen.size ? out : null;
}

/**
 * TBA's GET /event/{key}/alliances: null, or a list of
 * `{ name, picks: ["frc254", ...], declines, backup, status }`.
 */
export function fromTba(body: unknown): Alliances | null {
  if (!Array.isArray(body)) return null;
  return tidy(
    body.map((a) => {
      const picks = a && typeof a === "object" ? (a as { picks?: unknown }).picks : null;
      return Array.isArray(picks) ? picks.map(teamNumberOf) : [];
    }),
  );
}

/**
 * Nexus's GET /event/{key}/alliances: a 2-D list of team-number strings, with
 * null for an alliance or slot that isn't filled yet. Also takes the same list
 * wrapped as `{ alliances: [...] }`.
 */
export function fromNexus(body: unknown): Alliances | null {
  const list =
    body && typeof body === "object" && !Array.isArray(body) ? (body as { alliances?: unknown }).alliances : body;
  if (!Array.isArray(list)) return null;
  return tidy(list.map((a) => (Array.isArray(a) ? a.map(teamNumberOf) : [])));
}

export const hasAlliances = (a: Alliances | null | undefined): a is Alliances => !!a && a.some((x) => x.length > 0);

/** Prefer Nexus when it has anything; TBA otherwise. */
export function pickSource(
  nexus: Alliances | null | undefined,
  tba: Alliances | null | undefined,
): { source: AllianceSource; alliances: Alliances } | null {
  if (hasAlliances(nexus)) return { source: "nexus", alliances: nexus };
  if (hasAlliances(tba)) return { source: "tba", alliances: tba };
  return null;
}

/** Where each team is: alliance number (1-based) and slot (0: captain). */
export function seats(alliances: Alliances): Map<number, { alliance: number; slot: number }> {
  const out = new Map<number, { alliance: number; slot: number }>();
  alliances.forEach((list, i) => list.forEach((team, slot) => out.set(team, { alliance: i + 1, slot })));
  return out;
}

/** The marker in PickEntry.updatedBy for a cross-off the app made by itself. */
export const ALLIANCE_BOT = "system:alliances";

/** "Crossed off: picked by alliance 3", or "captain of alliance 1". Saved as the row's lastAction. */
export function crossOffText(seat: { alliance: number; slot: number }): string {
  return seat.slot === 0
    ? `Crossed off: captain of alliance ${seat.alliance}`
    : `Crossed off: picked by alliance ${seat.alliance}`;
}

/**
 * Someone put a team back after it was on an alliance. Saved as lastAction, so
 * every phone knows not to cross it off again.
 */
export const RESTORED = "restored";

export interface CrossOff {
  team: number;
  alliance: number;
  slot: number;
  lastAction: string;
}

/**
 * The teams to cross off now, and the teams to remember as dealt with.
 *
 * - A team on an alliance that isn't crossed off yet gets crossed off once.
 * - `handled` is every team this phone has already dealt with. A team in it is
 *   never crossed off again, so when a person un-crosses one, it stays put.
 * - A row whose lastAction is RESTORED was put back by a person on some phone:
 *   left alone too.
 * - A team that's already crossed off (by anyone) counts as dealt with.
 */
export function planCrossOffs(
  alliances: Alliances,
  entries: Iterable<{ team: number; picked: boolean; lastAction?: string | null; deletedAt?: number | null }>,
  handled: Iterable<number>,
): { cross: CrossOff[]; handled: number[] } {
  const done = new Set(handled);
  const byTeam = new Map<number, { picked: boolean; lastAction?: string | null }>();
  for (const e of entries) if (!e.deletedAt) byTeam.set(e.team, e);
  const cross: CrossOff[] = [];
  for (const [team, seat] of seats(alliances)) {
    if (done.has(team)) continue;
    done.add(team);
    const row = byTeam.get(team);
    if (row?.picked || row?.lastAction === RESTORED) continue;
    cross.push({ team, ...seat, lastAction: crossOffText(seat) });
  }
  return { cross, handled: [...done].sort((a, b) => a - b) };
}

/** Has any playoff match been played? Then selection is over (unless alliances are still filling). */
export function playoffsStarted(matches: readonly { comp_level: string; actual_time: number | null; alliances: { red: { score: number } } }[]): boolean {
  return matches.some((m) => m.comp_level !== "qm" && (m.actual_time != null || m.alliances.red.score >= 0));
}

/** Worth asking: alliances are out, or playoffs haven't started (selection may be coming). */
export function shouldFollow(stored: Alliances | null | undefined, started: boolean): boolean {
  return hasAlliances(stored) || !started;
}

/**
 * A made-up selection for demo mode: the top 8 seeds are captains, and the rest
 * are picked by EPA in the usual order (round 1 down, round 2 back up). The first
 * `steps` moves are shown: in round 1 each captain steps up and picks, in round 2
 * the picks go back up from alliance 8.
 */
export function demoSelection(seeds: readonly number[], byEpa: readonly number[], steps: number): Alliances {
  const captains = seeds.slice(0, 8);
  const alliances: Alliances = captains.map(() => []);
  const pool = byEpa.filter((t) => !captains.includes(t));
  const moves: [number, number][] = [];
  captains.forEach((c, i) => {
    moves.push([i, c]);
    const pick = pool.shift();
    if (pick !== undefined) moves.push([i, pick]);
  });
  for (let i = captains.length - 1; i >= 0; i--) {
    const pick = pool.shift();
    if (pick !== undefined) moves.push([i, pick]);
  }
  for (const [i, team] of moves.slice(0, Math.max(0, steps))) alliances[i].push(team);
  return alliances;
}

/** How many moves a demo selection has: 8 captains and 16 picks with 8 alliances. */
export const DEMO_SELECTION_MOVES = 24;
