/**
 * Small formatters shared by every screen. Pure, no React.
 *
 * Match keys follow TBA: `${eventKey}_${compLevel}${set}m${match}`, except
 * qualifications, which drop the set: `2026mdbob_qm14`.
 */

export type CompLevel = "qm" | "ef" | "qf" | "sf" | "f";

export interface ParsedMatchKey {
  eventKey: string;
  compLevel: CompLevel;
  /** TBA's set_number. Always 1 for quals. */
  set: number;
  /** TBA's match_number. */
  match: number;
}

const COMP_LEVEL_ORDER: Record<CompLevel, number> = { qm: 0, ef: 1, qf: 2, sf: 3, f: 4 };
const KEY_RE = /^(?:(.*)_)?(qm|ef|qf|sf|f)(\d+)(?:m(\d+))?$/;

/** Splits a TBA match key. Null when it is not one. Accepts the part after "_" on its own too. */
export function parseMatchKey(matchKey: string): ParsedMatchKey | null {
  const m = KEY_RE.exec(matchKey);
  if (!m) return null;
  const compLevel = m[2] as CompLevel;
  const a = Number(m[3]);
  if (compLevel === "qm") {
    if (m[4] !== undefined) return null;
    return { eventKey: m[1] ?? "", compLevel, set: 1, match: a };
  }
  if (m[4] === undefined) return null;
  return { eventKey: m[1] ?? "", compLevel, set: a, match: Number(m[4]) };
}

/** Sort order for match keys: comp level, then set, then match. Keys that don't parse go last. */
export function compareMatchKeys(a: string, b: string): number {
  const pa = parseMatchKey(a);
  const pb = parseMatchKey(b);
  if (pa && pb) {
    return (
      COMP_LEVEL_ORDER[pa.compLevel] - COMP_LEVEL_ORDER[pb.compLevel] ||
      pa.set - pb.set ||
      pa.match - pb.match ||
      (a < b ? -1 : a > b ? 1 : 0)
    );
  }
  if (pa) return -1;
  if (pb) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * `2026mdbob_qm14` → `Q14`, `_sf3m1` → `SF3`, `_f1m2` → `F2`, `_qf2m1` → `QF2-1`.
 *
 * Double-elimination semifinals are one match per set, so the set is the name.
 * An sf match number above 1 (an old best-of-3 bracket) keeps it: `SF1-2`.
 * Finals are one set, so the match is the name.
 */
export function matchLabel(matchKey: string): string {
  const p = parseMatchKey(matchKey);
  if (!p) {
    const tail = matchKey.slice(matchKey.lastIndexOf("_") + 1);
    return tail.toUpperCase();
  }
  switch (p.compLevel) {
    case "qm":
      return `Q${p.match}`;
    case "sf":
      return p.match === 1 ? `SF${p.set}` : `SF${p.set}-${p.match}`;
    case "f":
      return p.set === 1 ? `F${p.match}` : `F${p.set}-${p.match}`;
    case "qf":
      return `QF${p.set}-${p.match}`;
    case "ef":
      return `EF${p.set}-${p.match}`;
  }
}

/** Tenths of a second into the match → `1:52`. Rounds down; negative counts as 0. */
export function clock(tenths: number): string {
  const s = Number.isFinite(tenths) ? Math.max(0, Math.floor(tenths / 10)) : 0;
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${m}:${ss < 10 ? "0" : ""}${ss}`;
}

/** The proof chip: `Q14 · 1:52`. */
export function timecode(matchKey: string, tenths: number): string {
  return `${matchLabel(matchKey)} · ${clock(tenths)}`;
}

/** A fraction (0.43) → `43%`. Null, undefined or NaN → `–`. */
export function pct(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "–";
  return `${Math.round(x * 100)}%`;
}

const MIN = 60_000;
const HOUR = 60 * MIN;

function dayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * "just now", "3 min ago", "2 hr ago", "yesterday", "4 days ago", then a date ("Mar 14").
 * Uses the device's calendar days for "yesterday". Times in the future (another
 * device's clock running fast) read "just now".
 */
export function relTime(ms: number, now: number = Date.now()): string {
  const diff = now - ms;
  if (diff < MIN) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MIN)} min ago`;
  // Calendar days between the two, robust to daylight-saving shifts.
  const days = Math.round((dayStart(now) - dayStart(ms)) / (24 * HOUR));
  if (days === 0 || diff < 6 * HOUR) return `${Math.floor(diff / HOUR)} hr ago`;
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}
