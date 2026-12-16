import { compareByTime, computeEpa, dedupeMatches } from "../epa";
import {
  compareSchedule,
  epaFromStatbotics,
  eventYear,
  slimMatch,
  sortEvents,
  teamFromKey,
  toEvent,
  toMatches,
  toOprs,
  toRankings,
  toTeam,
} from "./normalize";
import type { EventBundle, TbaMatch, TeamEpa, TeamSeason } from "./types";

/**
 * What the /api/tba routes do, minus HTTP. The fetchers are passed in, so
 * tests run these on fixtures with no network: the routes pass the real
 * `tba` and `statbotics` from ./client.
 */

export type TbaGet = (path: string, opts?: { notFound?: string }) => Promise<unknown>;
/** Resolves to null when Statbotics is down. */
export type StatboticsGet = (path: string) => Promise<unknown>;

/** Most TBA requests in flight at once for one seasons download. */
export const SEASON_CONCURRENCY = 8;

/** Run at most `max` of the given tasks at once. */
export function createLimiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    if (active >= max) return;
    const start = waiting.shift();
    if (!start) return;
    active++;
    start();
  };
  return function limit<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      });
      next();
    });
  };
}

const noEvent = (key: string) => `The Blue Alliance has no event "${key}". Check the event key.`;

/**
 * Everything a phone saves for one event, fetched in parallel: the event,
 * teams, matches (with score breakdowns), OPRs, rankings, and Statbotics EPA.
 *
 * Statbotics failing (or knowing nothing about the event) is normal: `epa` is
 * then {} and `fetched.statbotics` is null, and the app fills EPA in from the
 * seasons download.
 */
export async function loadEventBundle(
  key: string,
  get: { tba: TbaGet; statbotics: StatboticsGet },
  now: () => number = Date.now,
): Promise<EventBundle> {
  const notFound = noEvent(key);
  const [event, teams, matches, oprs, rankings, sb] = await Promise.all([
    get.tba(`/event/${key}`, { notFound }),
    get.tba(`/event/${key}/teams`, { notFound }),
    get.tba(`/event/${key}/matches`, { notFound }),
    get.tba(`/event/${key}/oprs`, { notFound }),
    get.tba(`/event/${key}/rankings`, { notFound }),
    get.statbotics(`/team_events?event=${encodeURIComponent(key)}&limit=200`).catch(() => null),
  ]);

  const epa = sb == null ? {} : epaFromStatbotics(sb);
  const at = now();
  return {
    key,
    event: toEvent(event),
    teams: (Array.isArray(teams) ? teams : [])
      .map(toTeam)
      .filter((t) => t.team_number > 0)
      .sort((a, b) => a.team_number - b.team_number),
    matches: toMatches(matches).sort(compareSchedule),
    oprs: toOprs(oprs),
    rankings: toRankings(rankings),
    epa,
    fetched: { tba: at, statbotics: Object.keys(epa).length ? at : null },
  };
}

export interface SeasonsResult {
  seasons: TeamSeason[];
  /** Our own EPA for every team at the event, from all their season matches. */
  epa: Record<number, TeamEpa>;
  /** Teams whose season couldn't be fetched this time. Their rows are missing from `seasons`. */
  failed: number[];
}

/**
 * Every event team's season so far (events and matches) for pre-scouting,
 * plus our own EPA for each, computed from all those matches.
 *
 * At most SEASON_CONCURRENCY TBA requests run at once. Matches are stored
 * without score breakdowns to keep the download small; the EPA is worked out
 * before they're dropped, since it needs foul points.
 *
 * One team failing doesn't sink the rest: it's listed in `failed`. If every
 * team fails, the first error is thrown.
 */
export async function loadSeasons(
  eventKey: string,
  tba: TbaGet,
  opts: { concurrency?: number; now?: () => number } = {},
): Promise<SeasonsResult> {
  const year = eventYear(eventKey);
  const limit = createLimiter(opts.concurrency ?? SEASON_CONCURRENCY);
  const now = opts.now ?? Date.now;

  const keys = await limit(() => tba(`/event/${eventKey}/teams/keys`, { notFound: noEvent(eventKey) }));
  const teams = [
    ...new Set((Array.isArray(keys) ? keys : []).map((k) => (typeof k === "string" ? teamFromKey(k) : null))),
  ]
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);

  type Got = { team: number; events: unknown; matches: TbaMatch[] } | { team: number; error: unknown };
  const got: Got[] = await Promise.all(
    teams.map(async (team): Promise<Got> => {
      try {
        const [events, matches] = await Promise.all([
          limit(() => tba(`/team/frc${team}/events/${year}/simple`)),
          limit(() => tba(`/team/frc${team}/matches/${year}`)),
        ]);
        return { team, events, matches: toMatches(matches) };
      } catch (error) {
        return { team, error };
      }
    }),
  );

  const ok = got.filter((g): g is Extract<Got, { matches: TbaMatch[] }> => !("error" in g));
  const failed = got.filter((g): g is Extract<Got, { error: unknown }> => "error" in g);
  if (!ok.length && failed.length) throw failed[0].error;

  const all = dedupeMatches(ok.flatMap((g) => g.matches));
  const allEpa = computeEpa(all, { teams: ok.map((g) => g.team) });
  const epa: Record<number, TeamEpa> = {};
  for (const g of ok) if (allEpa[g.team]) epa[g.team] = allEpa[g.team];

  const fetchedAt = now();
  const seasons: TeamSeason[] = ok.map((g) => ({
    team: g.team,
    year,
    events: sortEvents((Array.isArray(g.events) ? g.events : []).map(toEvent)),
    matches: dedupeMatches(g.matches).sort(compareByTime).map(slimMatch),
    fetchedAt,
  }));

  return { seasons, epa, failed: failed.map((g) => g.team) };
}
