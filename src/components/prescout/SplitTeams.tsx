"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardTitle, plural } from "@/components/pit/parts";
import { OUR_TEAM } from "@/components/pit/pit";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import type { Member } from "@/lib/model";
import type { EventBundle } from "@/lib/tba/types";
import { cn } from "@/lib/utils";
import { applySplit, giveTeam, type PrescoutIndex } from "./data";
import { ScoutPicker } from "./ScoutPicker";
import { changedTeams, shares, splitTeams } from "./split";

/** Head scout: pick who pre-scouts, split the teams evenly in one tap, then move single teams. */
export function SplitTeams({
  eventKey,
  bundle,
  index,
  members,
}: {
  eventKey: string;
  bundle: EventBundle;
  index: PrescoutIndex;
  members: Member[];
}) {
  const checkins = useLiveQuery(
    async () => (await db.checkins.where("eventKey").equals(eventKey).toArray()).filter((c) => c.present && !c.deletedAt),
    [eventKey],
  );
  const [picked, setPicked] = useState<string[] | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const teams = useMemo(
    () => bundle.teams.map((t) => t.team_number).filter((n) => n !== OUR_TEAM).sort((a, b) => a - b),
    [bundle.teams],
  );
  const current = useMemo(() => {
    const m = new Map<number, string>();
    for (const t of teams) {
      const row = index.byTeam.get(t);
      if (row) m.set(t, row.scoutId);
    }
    return m;
  }, [teams, index]);
  const memberIds = new Set(members.map((m) => m.id));

  // Until the head scout taps someone: whoever already has teams, else the event roster, else everyone.
  const holders = [...new Set(current.values())].filter((id) => memberIds.has(id));
  const present = (checkins ?? []).map((c) => c.scoutId).filter((id) => memberIds.has(id));
  const chosen = picked ?? (holders.length ? holders : present.length ? present : members.map((m) => m.id));
  const chosenOrdered = members.filter((m) => chosen.includes(m.id)).map((m) => m.id);

  const counts = new Map<string, number>();
  for (const s of current.values()) counts.set(s, (counts.get(s) ?? 0) + 1);
  const assigned = current.size;
  const each = shares(teams.length, chosenOrdered.length);

  function toggle(id: string) {
    setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  }

  async function split() {
    const next = splitTeams(teams, chosenOrdered, current);
    const moved = changedTeams(current, next);
    if (!moved.length) return toast("Already split evenly");
    await applySplit(eventKey, index.rows, teams, next);
    toast.success(
      assigned ? `Moved ${plural(moved.length, "team")}` : `Split ${teams.length} teams between ${plural(chosenOrdered.length, "person", "people")}`,
    );
  }

  async function clear() {
    if (!confirmClear) return setConfirmClear(true);
    setConfirmClear(false);
    await applySplit(eventKey, index.rows, teams, new Map());
    toast.success("Took back every team");
  }

  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Someone who left";
  const groups = [
    ...members.filter((m) => counts.has(m.id) || chosen.includes(m.id)).map((m) => m.id),
    // Teams held by someone who left the team.
    ...[...counts.keys()].filter((id) => !memberIds.has(id)),
  ];
  const unassigned = teams.filter((t) => !current.has(t));

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle aside={`${teams.length} teams`}>Who pre-scouts</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          {chosenOrdered.length
            ? `${plural(chosenOrdered.length, "person", "people")}, ${each[each.length - 1]}${each[0] !== each[each.length - 1] ? ` to ${each[0]}` : ""} teams each.`
            : "Tap the people who will pre-scout."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {members.map((m) => (
            <Toggle key={m.id} on={chosen.includes(m.id)} onClick={() => toggle(m.id)}>
              {m.name}
            </Toggle>
          ))}
        </div>
        <Button size="xl" className="mt-5 w-full" disabled={!chosenOrdered.length} onClick={() => void split()}>
          {assigned ? "Split again" : "Split evenly"}
        </Button>
        {assigned > 0 && (
          <p className="mt-2 text-[13px] text-ink-3">Splitting again keeps teams where they are when it can.</p>
        )}
      </Card>

      {assigned > 0 && (
        <Card>
          <CardTitle aside={`${assigned} of ${teams.length} given out`}>The split</CardTitle>
          <p className="mt-1 text-[14px] text-ink-2">Tap a team to give it to someone else.</p>
          <div className="mt-4 space-y-5">
            {groups.map((id) => {
              const mine = teams.filter((t) => current.get(t) === id);
              return (
                <div key={id}>
                  <p className="text-[15px] font-medium">
                    {nameOf(id)} <span className="tabular font-normal text-ink-3">{plural(mine.length, "team")}</span>
                  </p>
                  {mine.length > 0 && <TeamChips teams={mine} onPick={setMoving} />}
                </div>
              );
            })}
            {unassigned.length > 0 && (
              <div>
                <p className="text-[15px] font-medium">
                  Not given out <span className="tabular font-normal text-ink-3">{plural(unassigned.length, "team")}</span>
                </p>
                <TeamChips teams={unassigned} onPick={setMoving} />
              </div>
            )}
          </div>
          <Button variant="ghost" className="mt-5 text-ink-2" onClick={() => void clear()}>
            {confirmClear ? "Tap again to take back every team" : "Take back every team"}
          </Button>
        </Card>
      )}

      <ScoutPicker
        open={moving != null}
        onOpenChange={(o) => !o && setMoving(null)}
        title={
          <>
            Give <span className="tabular font-mono">{moving}</span> to
          </>
        }
        description={moving != null ? bundle.teams.find((t) => t.team_number === moving)?.nickname : undefined}
        members={members}
        current={moving != null ? (current.get(moving) ?? null) : null}
        detail={(id) => (counts.get(id) ? plural(counts.get(id)!, "team") : null)}
        onPick={(scoutId) => moving != null && void giveTeam(eventKey, index.rows, moving, scoutId)}
      />
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-11 rounded-[12px] border px-4 text-[15px] transition-colors duration-150 ease-[var(--ease-out)]",
        on ? "border-primary bg-primary text-primary-foreground" : "border-line bg-card text-ink hover:bg-raised",
      )}
    >
      {children}
    </button>
  );
}

function TeamChips({ teams, onPick }: { teams: number[]; onPick: (t: number) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {teams.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onPick(t)}
          className="tabular h-11 min-w-16 rounded-[12px] border border-line bg-card px-3 font-mono text-[15px] transition-colors hover:bg-raised"
        >
          {t}
        </button>
      ))}
    </div>
  );
}
