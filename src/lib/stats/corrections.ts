import type { Correction, Report } from "@/lib/model";

/** A head scout's flag on a report: still counted, but marked. */
export interface Flag {
  note: string | null;
  byName: string;
}

/**
 * A report as the stats see it, after the head scout's corrections. A new
 * object: the original report (and its taps) are never changed.
 */
export interface EffectiveReport extends Report {
  /** Excluded from stats; still returned so the UI can show it greyed out. */
  discarded: boolean;
  flagged: Flag | null;
  /** Tenths of a second added to every tap. 0 when there is no shift. */
  shift: number;
  /** The team the scout entered, when a team correction moved the report. Null otherwise. */
  teamChangedFrom: number | null;
  /** Field ids whose answer a correction replaced. */
  fieldsChanged: string[];
  /** The corrections in effect on this report (one per kind, or per field), newest first. */
  corrections: Correction[];
  /** The untouched report the scout submitted. */
  original: Report;
}

/** True when `a` should win over `b`: newer updatedAt, then newer createdAt, then larger id. */
function newer(a: Correction, b: Correction): boolean {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt;
  return a.id > b.id;
}

function fieldValue(v: unknown): { field: string; value: unknown } | null {
  if (v && typeof v === "object" && "field" in v && typeof (v as { field: unknown }).field === "string") {
    const o = v as { field: string; value?: unknown };
    return { field: o.field, value: o.value };
  }
  return null;
}

function teamValue(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
}

function shiftValue(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;
}

/**
 * Turns submitted reports plus head-scout corrections into the reports stats count.
 *
 * - Reports that are deleted or never submitted are left out entirely.
 * - Deleted corrections are ignored (that is how a correction is undone).
 * - Per (report, kind), and per field for `field`, the newest correction wins.
 * - Discarded reports come back with `discarded: true`; teamStats skips them.
 *
 * Malformed correction values (a shift that isn't a number, a team that isn't a
 * positive integer, a field correction without a field id) are ignored.
 */
export function applyCorrections(reports: Report[], corrections: Correction[]): EffectiveReport[] {
  // targetId -> winning correction per kind/field key
  const winners = new Map<string, Map<string, Correction>>();
  for (const c of corrections) {
    if (c.deletedAt != null) continue;
    let slot: string = c.kind;
    if (c.kind === "field") {
      const fv = fieldValue(c.value);
      if (!fv) continue;
      slot = `field:${fv.field}`;
    }
    let byKind = winners.get(c.targetId);
    if (!byKind) winners.set(c.targetId, (byKind = new Map()));
    const prev = byKind.get(slot);
    if (!prev || newer(c, prev)) byKind.set(slot, c);
  }

  const out: EffectiveReport[] = [];
  for (const r of reports) {
    if (r.deletedAt != null || r.submittedAt == null) continue;
    const eff: EffectiveReport = {
      ...r,
      taps: r.taps.slice(),
      fields: { ...r.fields },
      discarded: false,
      flagged: null,
      shift: 0,
      teamChangedFrom: null,
      fieldsChanged: [],
      corrections: [],
      original: r,
    };
    const byKind = winners.get(r.id);
    if (byKind) {
      for (const c of byKind.values()) {
        switch (c.kind) {
          case "discard":
            eff.discarded = true;
            break;
          case "flag":
            eff.flagged = { note: c.note, byName: c.byName };
            break;
          case "shift": {
            const s = shiftValue(c.value);
            if (s === null) continue;
            eff.shift = s;
            if (s !== 0) eff.taps = r.taps.map((tap) => ({ ...tap, t: Math.max(0, tap.t + s) }));
            break;
          }
          case "team": {
            const team = teamValue(c.value);
            if (team === null) continue;
            if (team !== r.team) {
              eff.team = team;
              eff.teamChangedFrom = r.team;
            }
            break;
          }
          case "field": {
            const fv = fieldValue(c.value)!;
            eff.fields[fv.field] = fv.value;
            eff.fieldsChanged.push(fv.field);
            break;
          }
        }
        eff.corrections.push(c);
      }
      eff.corrections.sort((a, b) => (newer(a, b) ? -1 : newer(b, a) ? 1 : 0));
    }
    out.push(eff);
  }
  return out;
}

/** The reports that count toward stats. */
export const counted = (reports: EffectiveReport[]) => reports.filter((r) => !r.discarded);
