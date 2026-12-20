import type { TbaMatch } from "@/lib/tba/types";

/** A stretch of matches a scout sits out. */
export interface Break {
  /** First match off. */
  from: string;
  /** Last match off. */
  to: string;
  /** How many matches off. */
  matches: number;
  /** The match they're back for, or null when nothing's assigned after it. */
  back: string | null;
}

export interface BreakPlan {
  /** Sitting out matches right now, before the next seat. */
  now: Break | null;
  /** The next break after the scout's next stretch of matches. */
  next: (Break & { after: string }) | null;
}

/**
 * A scout's breaks from their seats: `upcoming` is every unplayed match in
 * schedule order, `mine` the match keys they're assigned and haven't sent yet.
 * Any gap of one match or more counts as a break.
 */
export function breakPlan(upcoming: TbaMatch[], mine: Set<string>): BreakPlan {
  const seats = upcoming.flatMap((m, i) => (mine.has(m.key) ? [i] : []));
  if (!seats.length) return { now: null, next: null };
  const span = (a: number, b: number, back: number | null): Break => ({
    from: upcoming[a].key,
    to: upcoming[b].key,
    matches: b - a + 1,
    back: back == null ? null : upcoming[back].key,
  });
  const now = seats[0] > 0 ? span(0, seats[0] - 1, seats[0]) : null;
  let next: BreakPlan["next"] = null;
  for (let k = 0; k < seats.length; k++) {
    const after = seats[k];
    const back = k + 1 < seats.length ? seats[k + 1] : null;
    if (back != null && back - after > 1) {
      next = { ...span(after + 1, back - 1, back), after: upcoming[after].key };
      break;
    }
    if (back == null && after < upcoming.length - 1) {
      next = { ...span(after + 1, upcoming.length - 1, null), after: upcoming[after].key };
    }
  }
  return { now, next };
}

/** When a match should start, in ms, from TBA's predicted or scheduled time. */
export function matchStart(m: TbaMatch | undefined): number | null {
  const s = m ? (m.predicted_time ?? m.time) : null;
  return s == null ? null : s * 1000;
}
