"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { TrustDot } from "@/components/receipts/Timecode";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { relTime } from "@/lib/format";
import type { Note } from "@/lib/model";
import type { PickRowData } from "./PickRow";

export interface SheetActions {
  /** Put the team at this 0-based place (works for ranked and unranked teams). */
  moveTo: (index: number) => void;
  unrank: () => void;
  mark: (mark: "dnp" | "picked", on: boolean) => void;
  addNote: (body: string) => Promise<void>;
  deleteNote: (note: Note) => void;
}

/**
 * Everything for one team in one sheet: move it (top, bottom, a number), mark it,
 * and its pick notes. The menu for precise and accessible moves; drag is the fast way.
 */
export function TeamSheet({
  row,
  rankedCount,
  focus,
  canOrder,
  lockedBy,
  meId,
  isLead,
  now,
  actions,
  onClose,
}: {
  row: PickRowData | null;
  rankedCount: number;
  focus: "actions" | "notes";
  canOrder: boolean;
  lockedBy: string | null;
  meId: string;
  isLead: boolean;
  now: number;
  actions: SheetActions;
  onClose: () => void;
}) {
  return (
    <Drawer open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent className="mx-auto w-full max-w-lg">
        {row && (
          <SheetBody
            key={row.team}
            row={row}
            rankedCount={rankedCount}
            focus={focus}
            canOrder={canOrder}
            lockedBy={lockedBy}
            meId={meId}
            isLead={isLead}
            now={now}
            actions={actions}
          />
        )}
      </DrawerContent>
    </Drawer>
  );
}

function SheetBody({
  row,
  rankedCount,
  focus,
  canOrder,
  lockedBy,
  meId,
  isLead,
  now,
  actions,
}: Omit<Parameters<typeof TeamSheet>[0], "row" | "onClose"> & { row: PickRowData }) {
  const { team, name, position, entry, notes } = row;
  const ranked = position !== null;
  const picked = !!entry?.picked;
  const dnp = !!entry?.dnp;
  // A ranked team can go anywhere on the list; a new one can also go just below the last.
  const max = ranked ? rankedCount : rankedCount + 1;

  const [place, setPlace] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const notesRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (focus !== "notes") return;
    // After the sheet has slid up.
    const t = setTimeout(() => {
      notesRef.current?.scrollIntoView({ block: "start" });
      textRef.current?.focus({ preventScroll: true });
    }, 250);
    return () => clearTimeout(t);
  }, [focus]);

  const n = Number(place);
  const placeOk = place !== "" && Number.isInteger(n) && n >= 1 && n <= max;

  function submitPlace(e: FormEvent) {
    e.preventDefault();
    if (!placeOk) return;
    actions.moveTo(n - 1);
    setPlace("");
  }

  async function submitNote(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true);
    try {
      await actions.addNote(body);
      setBody("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-0 overflow-y-auto px-4 pb-[calc(20px+env(safe-area-inset-bottom))]">
      <DrawerHeader className="px-0 pt-3 pb-4 text-left md:text-left">
        <DrawerTitle className="flex min-w-0 items-baseline gap-2 text-[26px] leading-8">
          <span className="figure">{team}</span>
          <span className="truncate text-[17px] font-semibold text-ink-2">{name}</span>
        </DrawerTitle>
        <DrawerDescription className="tabular text-left text-[13px] text-ink-3">
          {ranked ? `Number ${position} of ${rankedCount}` : "Not ranked yet"}
          {row.changed ? ` · ${row.changed}` : ""}
        </DrawerDescription>
      </DrawerHeader>

      <dl className="tabular grid grid-cols-3 gap-x-3 gap-y-3">
        {row.cells.map((c) => (
          <div key={c.id} className="min-w-0">
            <dt className="truncate text-[12px] text-ink-3">{c.label}</dt>
            <dd className="flex items-center gap-1.5 text-[15px]">
              {c.value}
              {c.trust && <TrustDot level={c.trust} />}
            </dd>
          </div>
        ))}
      </dl>
      <Button asChild variant="secondary" size="lg" className="mt-4 w-full">
        <Link href={`/team?n=${team}`}>Open team page</Link>
      </Button>

      <section className="mt-6" aria-label="Marks">
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="lg"
            variant={picked ? "default" : "secondary"}
            aria-pressed={picked}
            onClick={() => actions.mark("picked", !picked)}
          >
            {picked ? "Picked" : "Cross off"}
          </Button>
          <Button
            size="lg"
            variant={dnp ? "destructive" : "secondary"}
            aria-pressed={dnp}
            disabled={!canOrder}
            onClick={() => actions.mark("dnp", !dnp)}
          >
            {dnp ? "Clear do not pick" : "Mark do not pick"}
          </Button>
        </div>
        <p className="mt-2 text-[13px] text-ink-3">
          {dnp
            ? "On the do not pick list, off the ranking. Clearing it puts the team with the unranked teams."
            : picked
              ? "Crossed off for everyone. Tap Picked to put it back."
              : "Cross off when another alliance picks them. Do not pick takes the team off the ranking."}
        </p>
      </section>

      <section className="mt-6" aria-label="Place on the list">
        {dnp ? null : canOrder ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" variant="secondary" disabled={position === 1} onClick={() => actions.moveTo(0)}>
                {ranked ? "Move to top" : "Add at the top"}
              </Button>
              <Button
                size="lg"
                variant="secondary"
                disabled={ranked && position === rankedCount}
                onClick={() => actions.moveTo(max - 1)}
              >
                {ranked ? "Move to bottom" : "Add at the bottom"}
              </Button>
            </div>
            <form onSubmit={submitPlace} className="mt-2 flex gap-2">
              <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input px-3 text-[15px] text-ink-2">
                <span className="shrink-0 whitespace-nowrap">{ranked ? "Move to #" : "Add at #"}</span>
                <Input
                  value={place}
                  onChange={(e) => setPlace(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  enterKeyHint="go"
                  aria-label={`Place, 1 to ${max}`}
                  placeholder={`1–${max}`}
                  className="tabular h-10 border-0 px-0 text-[17px] text-ink shadow-none focus-visible:ring-0"
                />
              </label>
              <Button type="submit" size="lg" disabled={!placeOk}>
                {ranked ? "Move" : "Add"}
              </Button>
            </form>
            {ranked && (
              <Button size="lg" variant="ghost" className="mt-2 w-full text-ink-2" onClick={actions.unrank}>
                Take off the list
              </Button>
            )}
          </>
        ) : (
          <p className="flex items-start gap-2 text-[14px] text-ink-2">
            <Lock className="mt-0.5 size-[18px] shrink-0 text-ink-3" strokeWidth={1.5} aria-hidden />
            {lockedBy ?? "A head scout"} locked the order for alliance selection. You can still cross off picked teams
            and add notes.
          </p>
        )}
      </section>

      <section ref={notesRef} className="mt-6 scroll-mt-4" aria-label="Notes">
        <h3 className="text-[18px] leading-6 font-bold">
          Notes{notes.length ? <span className="tabular text-ink-3"> · {notes.length}</span> : null}
        </h3>
        <form onSubmit={submitNote} className="mt-2 space-y-2">
          <Textarea
            ref={textRef}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Drivetrain broke in Q42"
            aria-label={`Note on ${team} for the pick list`}
            enterKeyHint="send"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            className="min-h-12 text-[16px]"
          />
          <Button type="submit" size="lg" className="w-full" disabled={!body.trim() || saving}>
            Add note
          </Button>
        </form>
        {notes.length > 0 && (
          <ul className="mt-4 divide-y divide-line">
            {notes.map((note) => (
              <li key={note.id} className="flex items-start gap-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] break-words whitespace-pre-wrap">{note.body}</p>
                  <p className="tabular mt-1 text-[12px] text-ink-3">
                    {note.authorId === meId ? "You" : note.authorName} · {relTime(note.createdAt, now)}
                  </p>
                </div>
                {(note.authorId === meId || isLead) && (
                  <Button variant="ghost" size="sm" className="h-11 text-ink-3" onClick={() => actions.deleteNote(note)}>
                    Delete
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
