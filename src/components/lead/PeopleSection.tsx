"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { mergeRemote } from "@/lib/db";
import { useEventKey } from "@/lib/event";
import { useNow } from "@/lib/hooks";
import type { Member, Role } from "@/lib/model";
import { useMember } from "@/lib/session";
import { setTeamCode, updateMember } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { hereToday, serverError, useCheckins, useMembers, useOnline } from "./data";
import { Card, CardTitle, Label, OfflineNote, Problem, Sheet, inputClass } from "./ui";

const DEMO_PEOPLE = "Demo mode has no server, so people and the team code can't change here. Set up Supabase to use this (see SETUP.md).";
const MIN_CODE = 6;

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase();
}

function Avatar({ m }: { m: Member }) {
  if (m.avatarUrl) {
    // Slack avatars are tiny remote images; next/image would need a remote pattern for no gain.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={m.avatarUrl} alt="" className="size-10 shrink-0 rounded-full bg-raised object-cover" />;
  }
  return (
    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-[13px] font-medium text-ink-2">
      {initials(m.name)}
    </span>
  );
}

const roleName = (r: Role) => (r === "lead" ? "Head scout" : "Scout");

/** Members with roles, promote and demote, remove, and the team code. */
export function PeopleSection() {
  const { member: me } = useMember();
  const members = useMembers();
  const eventKey = useEventKey();
  const checkins = useCheckins(eventKey);
  const online = useOnline();
  const now = useNow();
  const [openId, setOpenId] = useState<string | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);

  const active = (members ?? []).filter((m) => !m.removedAt);
  const removed = (members ?? []).filter((m) => m.removedAt);
  const here = new Set((checkins ?? []).filter((c) => hereToday(c, now)).map((c) => c.scoutId));
  const leads = active.filter((m) => m.role === "lead").length;
  const open = members?.find((m) => m.id === openId) ?? null;

  return (
    <div className="space-y-4">
      {!online && <OfflineNote>You&rsquo;re offline. Changing people and the team code need internet.</OfflineNote>}
      <Card className="p-0">
        <div className="px-5 pt-5 pb-3">
          <CardTitle aside={`${active.length} people · ${leads} head ${leads === 1 ? "scout" : "scouts"}`}>Team</CardTitle>
        </div>
        <ul className="divide-y divide-line border-t border-line">
          {active.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setOpenId(m.id)}
                className="flex min-h-16 w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-raised"
              >
                <Avatar m={m} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">
                    {m.name}
                    {m.id === me.id && <span className="text-ink-3"> · you</span>}
                  </span>
                  <span className="block text-[13px] text-ink-3">
                    {roleName(m.role)} · {m.via === "slack" ? "Slack" : "team code"}
                    {here.has(m.id) && <span className="text-good-ink"> · here today</span>}
                  </span>
                </span>
                <ChevronRight className="size-[18px] shrink-0 text-ink-3" strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
        {removed.length > 0 && (
          <div className="border-t border-line">
            <button
              type="button"
              onClick={() => setShowRemoved((v) => !v)}
              aria-expanded={showRemoved}
              className="h-12 w-full px-5 text-left text-[14px] text-ink-2 transition-colors hover:bg-raised"
            >
              {showRemoved ? "Hide removed people" : `Removed people (${removed.length})`}
            </button>
            {showRemoved && (
              <ul className="divide-y divide-line border-t border-line">
                {removed.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(m.id)}
                      className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-left text-ink-2 transition-colors hover:bg-raised"
                    >
                      <Avatar m={m} />
                      <span className="flex-1 truncate text-[15px]">{m.name}</span>
                      <ChevronRight className="size-[18px] text-ink-3" strokeWidth={1.5} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <TeamCodeCard online={online} />

      <PersonSheet person={open} isMe={open?.id === me.id} online={online} onClose={() => setOpenId(null)} />
    </div>
  );
}

function PersonSheet({
  person,
  isMe,
  online,
  onClose,
}: {
  person: Member | null;
  isMe: boolean;
  online: boolean;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [name, setName] = useState<string | null>(null);

  function close() {
    setProblem(null);
    setConfirmRemove(false);
    setName(null);
    onClose();
  }

  async function change(c: { role?: Role; removed?: boolean; name?: string }, done: string) {
    if (!person) return;
    setBusy(true);
    setProblem(null);
    try {
      const updated = await updateMember({ id: person.id, ...c });
      // The server owns members; keep its answer so the list updates before the next sync.
      await mergeRemote("members", updated);
      toast.success(done);
      close();
    } catch (e) {
      setProblem(serverError(e, DEMO_PEOPLE));
    } finally {
      setBusy(false);
    }
  }

  const draft = name ?? person?.name ?? "";
  return (
    <Sheet
      open={person != null}
      onOpenChange={(o) => !o && close()}
      title={person?.name ?? ""}
      description={person ? `${person.removedAt ? "Removed" : roleName(person.role)} · joined with ${person.via === "slack" ? "Slack" : "the team code"}` : undefined}
    >
      {person && (
        <div className="space-y-5 pt-1">
          {!online && <OfflineNote>Changing people needs internet.</OfflineNote>}
          <Problem>{problem}</Problem>
          {person.removedAt ? (
            <Button size="lg" className="w-full" disabled={busy || !online} onClick={() => change({ removed: false }, `${person.name} is back on the team`)}>
              Add back to the team
            </Button>
          ) : (
            <>
              <div className="space-y-2">
                <Button
                  size="lg"
                  variant="secondary"
                  className="w-full"
                  disabled={busy || !online}
                  onClick={() =>
                    change(
                      { role: person.role === "lead" ? "scout" : "lead" },
                      person.role === "lead" ? `${person.name} is a scout now` : `${person.name} is a head scout now`,
                    )
                  }
                >
                  {person.role === "lead" ? "Make a scout" : "Make a head scout"}
                </Button>
                <p className="text-[13px] text-ink-3">
                  {person.role === "lead"
                    ? isMe
                      ? "You'll lose the head scout tools. The last head scout can't step down."
                      : "They keep scouting but lose the head scout tools."
                    : "Head scouts choose the event, assign scouts and correct reports."}
                </p>
              </div>

              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft.trim() && draft.trim() !== person.name) void change({ name: draft.trim() }, "Name changed");
                }}
              >
                <Label htmlFor="person-name">Name</Label>
                <div className="flex gap-2">
                  <input id="person-name" value={draft} onChange={(e) => setName(e.target.value)} className={inputClass} autoComplete="off" />
                  <Button type="submit" size="lg" variant="secondary" disabled={busy || !online || !draft.trim() || draft.trim() === person.name}>
                    Save
                  </Button>
                </div>
              </form>

              <div className="border-t border-line pt-5">
                {confirmRemove ? (
                  <div className="space-y-3">
                    <p className="text-[14px] text-ink-2">
                      {isMe ? "You" : person.name} will be signed out of the team. Their reports stay. You can add them back later.
                    </p>
                    <div className="flex gap-2">
                      <Button size="lg" variant="secondary" onClick={() => setConfirmRemove(false)}>
                        Keep
                      </Button>
                      <Button
                        size="lg"
                        variant="destructive"
                        className="flex-1"
                        disabled={busy || !online}
                        onClick={() => change({ removed: true }, `${person.name} was removed`)}
                      >
                        Remove {isMe ? "me" : person.name.split(/\s+/)[0]}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button size="lg" variant="ghost" className="w-full text-bad-ink" disabled={busy || !online} onClick={() => setConfirmRemove(true)}>
                    Remove from the team
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function TeamCodeCard({ online }: { online: boolean }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const short = code.trim().length < MIN_CODE;

  async function submit() {
    setBusy(true);
    setProblem(null);
    setDone(false);
    try {
      await setTeamCode(code.trim());
      setDone(true);
      setCode("");
      toast.success("Team code changed");
    } catch (e) {
      setProblem(serverError(e, DEMO_PEOPLE));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Team code</CardTitle>
      <p className="mt-1 text-[14px] text-ink-2">
        People without Slack join by typing this. Changing it doesn&rsquo;t sign anyone out. Only a scrambled copy is stored, so
        nobody can look it up later: write it down.
      </p>
      <form
        className="mt-4 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!short) void submit();
        }}
      >
        <Label htmlFor="team-code">New code, at least {MIN_CODE} characters</Label>
        <div className="flex gap-2">
          <input
            id="team-code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setDone(false);
            }}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className={cn(inputClass, "font-mono")}
          />
          <Button type="submit" size="lg" disabled={busy || short || !online}>
            {busy ? "Saving" : "Set code"}
          </Button>
        </div>
      </form>
      <Problem className="mt-3">{problem}</Problem>
      {done && <p className="mt-3 text-[14px] text-good-ink">Saved. Share the new code with new scouts.</p>}
    </Card>
  );
}

/** One line for the tool list. */
export function PeopleSummary() {
  const members = useMembers();
  if (!members) return null;
  const active = members.filter((m) => !m.removedAt);
  const leads = active.filter((m) => m.role === "lead").length;
  return (
    <>
      {active.length} {active.length === 1 ? "person" : "people"} · {leads} head {leads === 1 ? "scout" : "scouts"}
    </>
  );
}
