"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { Assignment, Member, Note } from "@/lib/model";
import { matchLabel } from "@/lib/format";
import { stationLabel } from "@/lib/schedule";
import { freeFor, handOffSeat, setNoteResolved, shortNames, useAssignments, useMembers } from "./data";

/**
 * Buttons to move a seat to someone who's free that match. Used for a head
 * scout handing off their own match and for covering a relief request
 * (`note` is then marked covered too).
 */
export function HandOff({ seat, by, note, onDone }: { seat: Assignment; by: string; note?: Note; onDone?: () => void }) {
  const members = useMembers();
  const assignments = useAssignments(seat.eventKey);
  const [busy, setBusy] = useState(false);
  if (!members || !assignments) return null;
  const free = freeFor(members, assignments, seat.matchKey, seat.scoutId);
  const names = shortNames(members);
  if (!free.length) return <p className="text-[14px] text-ink-2">Everyone else is already in {matchLabel(seat.matchKey)}. Swap two seats in Assignments.</p>;

  async function give(to: Member) {
    setBusy(true);
    try {
      await handOffSeat(seat, to.id, by);
      if (note) await setNoteResolved(note, true);
      toast.success(`${matchLabel(seat.matchKey)} ${stationLabel(seat.station)} is now ${names.get(to.id) ?? to.name}'s. Tell them in person too.`);
      onDone?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={`Give ${matchLabel(seat.matchKey)} to`}>
      {free.map((m) => (
        <button
          key={m.id}
          type="button"
          disabled={busy}
          onClick={() => void give(m)}
          className="min-h-11 rounded-[12px] border border-line bg-card px-3.5 text-[15px] font-semibold transition-colors hover:bg-raised active:scale-[0.98] disabled:opacity-50"
        >
          {names.get(m.id) ?? m.name}
        </button>
      ))}
    </div>
  );
}
