import type { FormField } from "@/game/types";

/**
 * Pit reports: one row per scout per team (`${eventKey}:${team}:${scoutId}`),
 * and the newest one counts (latestPit in @/lib/stats). Anyone can edit a
 * team's pit report: the form starts from the newest one and saves into the
 * editor's own row. That keeps row-level security simple (you only ever change
 * your own rows), keeps every earlier version, and never makes duplicates.
 */
export const pitReportId = (eventKey: string, team: number, scoutId: string) => `${eventKey}:${team}:${scoutId}`;

/** Our own team. Nobody pit-scouts or pre-scouts it. */
export const OUR_TEAM = 686;

export interface FieldSection {
  title: string;
  fields: FormField[];
}

/** Fields grouped by their section, in the order sections first appear. Fields without one go under "More". */
export function sectionsOf(fields: FormField[]): FieldSection[] {
  const out: FieldSection[] = [];
  for (const f of fields) {
    const title = f.section ?? "More";
    let s = out.find((x) => x.title === title);
    if (!s) out.push((s = { title, fields: [] }));
    s.fields.push(f);
  }
  return out;
}

/** Is this an answer, or an empty control? */
export function answered(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** How many of the form's fields have an answer. */
export function answeredCount(fields: FormField[], values: Record<string, unknown> | null | undefined): number {
  if (!values) return 0;
  return fields.filter((f) => answered(values[f.id])).length;
}

/** Drops empty answers so saved rows (and QR codes) stay small. */
export function cleanFields(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) if (answered(v)) out[k] = v;
  return out;
}

/** Teams matching a search: by number prefix, or by any word in the name. */
export function matchesSearch(team: { team_number: number; nickname: string }, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (/^\d+$/.test(q)) return String(team.team_number).startsWith(q);
  return team.nickname.toLowerCase().includes(q) || String(team.team_number).includes(q);
}
