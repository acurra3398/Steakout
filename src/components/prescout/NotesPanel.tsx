"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Card, CardTitle, plural } from "@/components/pit/parts";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { newId, type Member, type Note } from "@/lib/model";
import { save } from "@/lib/sync";

/** Soft delete, so the delete syncs and Undo can bring it back. */
const softDelete = (n: Note) => save("notes", { ...n, deletedAt: Date.now() });

const textarea =
  "w-full rounded-[10px] border border-line-strong bg-card px-3 py-2.5 text-[16px] leading-6 placeholder:text-ink-3";

/**
 * Notes of one kind on a team (pre-scout) or a match (brief). Saved on the
 * phone first, so they work offline, then synced. You edit and delete your own;
 * a head scout can tidy anyone's.
 */
export function NotesPanel({
  eventKey,
  kind,
  team = null,
  matchKey = null,
  member,
  isLead,
  title,
  placeholder,
  empty,
}: {
  eventKey: string;
  kind: Note["kind"];
  team?: number | null;
  matchKey?: string | null;
  member: Member;
  isLead: boolean;
  title: string;
  placeholder: string;
  empty: string;
}) {
  const now = useNow();
  const notes = useLiveQuery(
    async () =>
      (await db.notes.where("eventKey").equals(eventKey).toArray())
        .filter(
          (n) =>
            n.kind === kind &&
            !n.deletedAt &&
            (team == null || n.team === team) &&
            (matchKey == null || n.matchKey === matchKey),
        )
        .sort((a, b) => b.createdAt - a.createdAt),
    [eventKey, kind, team, matchKey],
  );
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  async function add() {
    const text = body.trim();
    if (!text) return;
    const note: Note = {
      id: newId(),
      updatedAt: Date.now(),
      deletedAt: null,
      eventKey,
      kind,
      team,
      matchKey,
      reportId: null,
      body: text,
      authorId: member.id,
      authorName: member.name,
      resolvedAt: null,
      createdAt: Date.now(),
    };
    await save("notes", note);
    setBody("");
  }

  async function remove(n: Note) {
    await softDelete(n);
    toast("Note deleted", {
      action: { label: "Undo", onClick: () => void save("notes", { ...n, deletedAt: null }) },
    });
  }

  return (
    <Card>
      <CardTitle aside={notes?.length ? plural(notes.length, "note") : undefined}>{title}</CardTitle>
      <form
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <textarea
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={placeholder}
          aria-label={title}
          className={textarea}
        />
        <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={!body.trim()}>
          Add note
        </Button>
      </form>

      {notes && notes.length === 0 && <p className="mt-4 text-[14px] text-ink-3">{empty}</p>}
      {notes && notes.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {notes.map((n) =>
            editing === n.id ? (
              <li key={n.id} className="py-3">
                <EditNote note={n} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={n.id} className="py-3">
                <p className="text-[15px] whitespace-pre-wrap">{n.body}</p>
                <div className="mt-1 flex items-center gap-1">
                  <p className="tabular min-w-0 flex-1 truncate text-[13px] text-ink-3">
                    {n.authorId === member.id ? "You" : n.authorName} · {relTime(n.createdAt, now)}
                  </p>
                  {(n.authorId === member.id || isLead) && (
                    <>
                      <Button variant="ghost" className="text-ink-2" onClick={() => setEditing(n.id)}>
                        Edit
                      </Button>
                      <Button variant="ghost" className="text-ink-2" onClick={() => void remove(n)}>
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </Card>
  );
}

function EditNote({ note, onDone }: { note: Note; onDone: () => void }) {
  const [body, setBody] = useState(note.body);
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const text = body.trim();
        if (text && text !== note.body) await save("notes", { ...note, body: text });
        onDone();
      }}
    >
      <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Edit note" className={textarea} />
      <div className="flex gap-2">
        <Button type="submit" disabled={!body.trim()}>
          Save
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
