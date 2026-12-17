/**
 * Pit addresses from FRC Nexus (GET /event/{key}/pits: `{ "254": "A12" }`).
 * Pure helpers shared by the server route and the phone.
 */

/** Team number -> pit address, as JSON keeps it (string keys). */
export type PitMap = Record<string, string>;

/** What GET /api/nexus/pits answers. `found` is false when the event has no pit map. */
export interface PitsResponse {
  pits: PitMap | null;
  found: boolean;
  error: string | null;
}

/** Keeps entries whose key is a team number and whose address is short text. */
export function parsePits(body: unknown): PitMap {
  const out: PitMap = {};
  if (!body || typeof body !== "object" || Array.isArray(body)) return out;
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    const team = /^(?:frc)?(\d{1,5})$/i.exec(k.trim())?.[1];
    const pit = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
    if (team && Number(team) > 0 && pit && pit.length <= 16) out[String(Number(team))] = pit;
  }
  return out;
}

/** "A2" before "A12" before "B1". Teams without a pit go last. */
export function comparePits(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** Made-up pit addresses for demo mode: rows A to D, in a fixed shuffled order like a real pit map. */
export function demoPits(teams: readonly number[]): PitMap {
  const out: PitMap = {};
  const mix = (t: number) => Math.imul(t, 2654435761) >>> 0;
  const sorted = [...teams].sort((a, b) => mix(a) - mix(b) || a - b);
  const perRow = Math.max(1, Math.ceil(sorted.length / 4));
  sorted.forEach((team, i) => {
    out[String(team)] = `${"ABCD"[Math.min(3, Math.floor(i / perRow))]}${(i % perRow) + 1}`;
  });
  return out;
}
