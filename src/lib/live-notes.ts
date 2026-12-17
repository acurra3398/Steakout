import { z } from "zod";
import type { Report } from "./model";

/** Stored in the report's JSON fields so drafts, QR and sync share one timeline. */
const LiveNote = z.object({
  t: z.number().int().nonnegative(), // tenths since Start, just like a tap
  body: z.string().trim().min(1),
});
export type LiveNote = z.infer<typeof LiveNote>;

export function liveNotes(report: Pick<Report, "fields"> & { shift?: number }): LiveNote[] {
  const rows = report.fields.liveNotes;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const note = LiveNote.safeParse(row);
    if (!note.success) return [];
    return [{ body: note.data.body, t: Math.max(0, note.data.t + (report.shift ?? 0)) }];
  });
}

export function noteMoments(reports: (Report & { shift?: number })[]) {
  return reports.flatMap((r) =>
    liveNotes(r).map((note) => ({
      ...note,
      matchKey: r.matchKey,
      station: r.station,
      team: r.team,
      by: r.scoutName,
      label: "Live note",
    })),
  ).sort((a, b) => a.t - b.t);
}

export type NoteMoment = ReturnType<typeof noteMoments>[number];

/** Compare against the player's clock, including pauses, seeks and stream offsets. */
export function notesAt(notes: NoteMoment[], startSeconds: number, videoSeconds: number) {
  return notes.filter(({ t }) => {
    const at = startSeconds + t / 10;
    return at <= videoSeconds && videoSeconds < at + 6;
  });
}
