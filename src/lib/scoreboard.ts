/**
 * The scout scoreboard: who has scouted what at this event. Pure: pass one
 * event's rows. Kept friendly on purpose: only people who have done something
 * get a place, and accuracy only shows once there are enough TBA checks to mean
 * something.
 */

/** Accuracy needs at least this many TBA checks before it shows. */
export const MIN_CHECKS = 5;

export interface ScoreRow {
  scoutId: string;
  name: string;
  /** Reports submitted at this event (one robot in one match each). */
  matches: number;
  /** Teams this person filled in a pit form for. */
  pit: number;
  /** Notes on teams, matches and the pick list (not mistake reports). */
  notes: number;
  /** Null until MIN_CHECKS checks. */
  accuracy: { agreed: number; checks: number } | null;
  /** TBA checks so far, shown while accuracy is still hidden. */
  checks: number;
  /** 1-based; people tied share a place. */
  place: number;
}

interface Input {
  members: readonly { id: string; name: string; removedAt?: number | null; deletedAt?: number | null }[];
  reports: readonly { scoutId: string; scoutName: string; submittedAt: number | null; deletedAt?: number | null }[];
  pit: readonly { scoutId: string; scoutName: string; team: number; deletedAt?: number | null }[];
  notes: readonly { authorId: string; authorName: string; kind: string; deletedAt?: number | null }[];
  accuracy: readonly { scoutId: string; checks: number; agreed: number }[];
}

export function scoreboard({ members, reports, pit, notes, accuracy }: Input): ScoreRow[] {
  const rows = new Map<string, Omit<ScoreRow, "place"> & { pitTeams: Set<number> }>();
  const row = (id: string, name: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { scoutId: id, name, matches: 0, pit: 0, notes: 0, accuracy: null, checks: 0, pitTeams: new Set() }));
    return r;
  };
  const names = new Map(members.filter((m) => !m.deletedAt).map((m) => [m.id, m.name]));

  for (const r of reports) if (!r.deletedAt && r.submittedAt != null) row(r.scoutId, r.scoutName).matches++;
  for (const p of pit) if (!p.deletedAt) row(p.scoutId, p.scoutName).pitTeams.add(p.team);
  for (const n of notes) if (!n.deletedAt && n.kind !== "mistake" && n.kind !== "relief") row(n.authorId, n.authorName).notes++;
  for (const a of accuracy) {
    const r = rows.get(a.scoutId);
    if (!r) continue;
    r.checks = a.checks;
    if (a.checks >= MIN_CHECKS) r.accuracy = { agreed: a.agreed, checks: a.checks };
  }

  const list = [...rows.values()]
    .map(({ pitTeams, ...r }) => ({ ...r, pit: pitTeams.size, name: names.get(r.scoutId) ?? r.name }))
    .filter((r) => r.matches + r.pit + r.notes > 0)
    .sort((a, b) => b.matches - a.matches || b.pit - a.pit || b.notes - a.notes || a.name.localeCompare(b.name));

  // Ties share the place of the first person with that score: 1, 2, 2, 4.
  const key = (r: (typeof list)[number]) => `${r.matches}:${r.pit}:${r.notes}`;
  let place = 0;
  return list.map((r, i) => {
    if (i === 0 || key(list[i - 1]) !== key(r)) place = i + 1;
    return { ...r, place };
  });
}

/** "Matches TBA 18 of 20 checks", or why it isn't shown yet. */
export function accuracyText(r: Pick<ScoreRow, "accuracy" | "checks">): string {
  if (r.accuracy) return `Matches TBA ${r.accuracy.agreed} of ${r.accuracy.checks} checks`;
  return r.checks ? `Accuracy shows after ${MIN_CHECKS} TBA checks (${r.checks} so far)` : `Accuracy shows after ${MIN_CHECKS} TBA checks`;
}
