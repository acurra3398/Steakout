"use client";

import type { NoteMoment } from "@/lib/live-notes";
import { Clip } from "./Clip";

/** Each timestamp opens the same playlist, starting at the selected note. */
export function NoteClips({ notes }: { notes: NoteMoment[] }) {
  if (!notes.length) return null;
  return (
    <ol className="mt-2 space-y-2">
      {notes.map((n, i) => (
        <li key={i} className="flex items-start gap-2">
          <Clip items={notes} start={i} matchKey={n.matchKey} t={n.t} className="h-11" />
          <div className="min-w-0 text-[14px] wrap-anywhere">
            <p className="text-[13px] font-medium text-ink-2">{n.by}</p>
            <p>{n.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
