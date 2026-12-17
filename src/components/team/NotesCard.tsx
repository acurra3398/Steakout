"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { relTime } from "@/lib/format";
import { newId, type Member, type Note, type NoteKind } from "@/lib/model";
import { save } from "@/lib/sync";
import { Meta, Panel, PanelTitle, Tag } from "./ui";

/** Wall clock for event handlers. */
const nowMs = () => Date.now();

const KIND_TAG: Partial<Record<NoteKind, string>> = { prescout: "Pre-scouting", pick: "Pick list" };

/** Notes on a team from everyone, newest first, and a box to add one. */
export function NotesCard({
  eventKey,
  team,
  notes,
  member,
  isLead,
  now,
}: {
  eventKey: string;
  team: number;
  notes: Note[];
  member: Member;
  isLead: boolean;
  now: number;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    try {
      await save("notes", {
        id: newId(),
        eventKey,
        kind: "team",
        team,
        matchKey: null,
        reportId: null,
        body: text,
        authorId: member.id,
        authorName: member.name,
        resolvedAt: null,
        createdAt: nowMs(),
        deletedAt: null,
      });
      setBody("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save the note. Try again");
    } finally {
      setBusy(false);
    }
  }

  async function remove(n: Note) {
    await save("notes", { ...n, deletedAt: nowMs() });
    toast("Note deleted");
  }

  return (
    <Panel>
      <PanelTitle>Notes</PanelTitle>
      {notes.length === 0 && <Meta className="mt-1">No notes yet</Meta>}
      <ul className="mt-1">
        {notes.map((n) => (
          <li key={n.id} className="border-t border-line py-3 first:border-t-0">
            <p className="text-[15px] whitespace-pre-wrap">{n.body}</p>
            <div className="mt-1 flex items-center gap-2">
              <Meta>
                {n.authorName} · {relTime(n.createdAt, now)}
              </Meta>
              {KIND_TAG[n.kind] && <Tag>{KIND_TAG[n.kind]}</Tag>}
              {(n.authorId === member.id || isLead) && (
                <Button variant="ghost" className="ml-auto text-[13px] text-ink-3" onClick={() => void remove(n)}>
                  Delete
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-3">
        <label htmlFor="team-note" className="sr-only">
          Add a note on {team}
        </label>
        <Textarea
          id="team-note"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={`Something worth knowing about ${team}`}
          maxLength={2000}
          className="min-h-20 text-[16px]"
        />
        <Button type="submit" size="lg" className="mt-3 w-full" disabled={busy || !body.trim()}>
          Add note
        </Button>
      </form>
    </Panel>
  );
}
