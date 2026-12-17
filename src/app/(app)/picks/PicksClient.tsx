"use client";

import { liveQuery } from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { Lock, LockOpen } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  addPickNote,
  appendTeams,
  moveTeam,
  setMark,
  setNoteDeleted,
  setPicksLock,
  unrank,
  writeRanks,
} from "@/components/picks/actions";
import { AllianceStatus } from "@/components/picks/AllianceStatus";
import { ListFrame, Panel, StatColumnHeads, statCells } from "@/components/picks/parts";
import { PickRow, type PickRowData } from "@/components/picks/PickRow";
import { TeamSheet, type SheetActions } from "@/components/picks/TeamSheet";
import { useAllianceFollow } from "@/components/picks/useAllianceFollow";
import { useAddDrag, useReorder } from "@/components/picks/useReorder";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { ALLIANCE_BOT } from "@/lib/alliances";
import { db } from "@/lib/db";
import { useCurrentEvent, useSettings } from "@/lib/event";
import { compareMatchKeys, relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { liveNotes } from "@/lib/live-notes";
import { nexusKeyFor } from "@/lib/nexus/pits-client";
import type { Note, PickEntry } from "@/lib/model";
import { bestAvailable, describeAction, NOT_RANKED, pickList } from "@/lib/picks";
import { useMember } from "@/lib/session";
import { useEventStats } from "@/lib/use-stats";

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Teams someone else changed in the last moment, to light up as they arrive. */
function useRemoteFlash(eventKey: string | null | undefined, meId: string): ReadonlySet<number> {
  const [flash, setFlash] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => {
    if (!eventKey) return;
    let seen: Map<number, number> | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = liveQuery(() => db.picks.where("eventKey").equals(eventKey).toArray()).subscribe((rows) => {
      const prev = seen;
      seen = new Map(rows.map((r) => [r.team, r.updatedAt]));
      if (!prev) return;
      // From another phone: merged clean from the server, or written by someone else.
      const changed = rows.filter(
        (r) => prev.get(r.team) !== r.updatedAt && (r.dirty === 0 || r.updatedBy !== meId),
      );
      if (!changed.length) return;
      setFlash(new Set(changed.map((r) => r.team)));
      clearTimeout(timer);
      timer = setTimeout(() => setFlash(new Set()), 1600);
    });
    return () => {
      sub.unsubscribe();
      clearTimeout(timer);
    };
  }, [eventKey, meId]);
  return flash;
}

export function PicksClient() {
  const { member, isLead } = useMember();
  const meId = member.id;
  const me = useMemo(() => ({ id: member.id, name: member.name }), [member.id, member.name]);
  const { eventKey, bundle, loading } = useCurrentEvent();
  const settings = useSettings();
  const stats = useEventStats();
  const now = useNow();

  const entries = useLiveQuery(
    async () => (eventKey ? await db.picks.where("eventKey").equals(eventKey).toArray() : []),
    [eventKey],
  );
  const notes = useLiveQuery(
    async () =>
      eventKey
        ? await db.notes
            .where("eventKey")
            .equals(eventKey)
            .filter((n) => n.kind === "pick" && !n.deletedAt)
            .toArray()
        : [],
    [eventKey],
  );
  const members = useLiveQuery(() => db.members.toArray(), []);
  const flash = useRemoteFlash(eventKey, member.id);
  const follow = useAllianceFollow(eventKey, bundle);
  const seats = follow.seats;
  /** Cross off or put back. Putting back a team that's on an alliance keeps the app from crossing it off again. */
  const togglePicked = useCallback(
    (team: number, on: boolean) => {
      if (eventKey) void setMark(eventKey, team, "picked", on, me, { onAlliance: seats.has(team) });
    },
    [eventKey, me, seats],
  );

  const lock = eventKey && settings?.picksLock?.eventKey === eventKey ? settings.picksLock : null;
  const canOrder = !lock || isLead;

  // A drop shows in its new place at once, before Dexie answers.
  const [pending, setPending] = useState<{ team: number; after: number | null; base: unknown } | null>(null);
  const [sheet, setSheet] = useState<{ team: number; focus: "actions" | "notes" } | null>(null);
  const [said, setSaid] = useState("");

  const list = useMemo(() => {
    if (!entries) return null;
    const epa = (t: number) => bundle?.epa[t]?.total ?? null;
    const teams = bundle?.teams.map((t) => t.team_number) ?? [];
    // Do not pick teams are never ranked, even if an older phone left a rank on the row.
    const rankable = entries.map((e) => (e.dnp && e.rank !== NOT_RANKED ? { ...e, rank: NOT_RANKED } : e));
    const { ranked, unranked } = pickList(rankable, teams, (a, b) => (epa(b) ?? -Infinity) - (epa(a) ?? -Infinity) || a - b);
    return { ranked, unranked, byTeam: new Map(entries.filter((e) => !e.deletedAt).map((e) => [e.team, e])) };
  }, [entries, bundle]);

  const onDrop = useCallback(
    (team: number, after: number | null) => {
      if (!eventKey || !canOrder) return;
      setPending({ team, after, base: entries });
      void moveTeam(eventKey, team, { after }, me).then((place) => setSaid(`${team} moved to number ${place}`));
    },
    [eventKey, entries, me, canOrder],
  );
  const onKeyMove = useCallback(
    (team: number, delta: -1 | 1) => {
      if (!eventKey || !list) return;
      const i = list.ranked.findIndex((e) => e.team === team);
      const to = i + delta;
      if (i === -1 || to < 0 || to >= list.ranked.length) return;
      void moveTeam(eventKey, team, { index: to }, me).then((place) => setSaid(`${team} moved to number ${place}`));
    },
    [eventKey, list, me],
  );
  const addDrag = useAddDrag(onDrop);
  const { rowRef, handleProps, dragging } = useReorder({ onDrop, onKeyMove });

  const rows = useMemo(() => {
    if (!list) return null;
    const names = new Map((bundle?.teams ?? []).map((t) => [t.team_number, t.nickname]));
    const who = new Map((members ?? []).map((m) => [m.id, firstName(m.name)]));
    const notesBy = new Map<number, Note[]>();
    for (const n of [...(notes ?? [])].sort((a, b) => b.createdAt - a.createdAt)) {
      if (n.team == null) continue;
      notesBy.set(n.team, [...(notesBy.get(n.team) ?? []), n]);
    }
    // Scouts' notes from each team's most recent scouted match.
    type LastGame = NonNullable<PickRowData["lastGame"]>;
    const lastGame = new Map<number, LastGame>();
    for (const r of stats?.reports ?? []) {
      if (r.discarded || r.deletedAt || !r.submittedAt) continue;
      const cur = lastGame.get(r.team);
      const cmp = cur ? compareMatchKeys(r.matchKey, cur.matchKey) : 1;
      if (cmp < 0) continue;
      const entry: LastGame = cmp > 0 || !cur ? { matchKey: r.matchKey, notes: [] } : cur;
      entry.notes.push(...liveNotes(r).map((n) => n.body));
      const body = typeof r.fields.notes === "string" ? r.fields.notes.trim() : "";
      if (body) entry.notes.push(body);
      lastGame.set(r.team, entry);
    }
    const anyPicked = list.ranked.some((e) => e.picked);
    const best = anyPicked ? bestAvailable(list.ranked)?.team : undefined;

    let order = list.ranked.map((e) => e.team);
    if (pending && pending.base === entries) {
      order = order.filter((t) => t !== pending.team);
      order.splice(pending.after === null ? 0 : order.indexOf(pending.after) + 1, 0, pending.team);
    }
    if (dragging) order = dragging.order;

    const changed = (e: PickEntry | null) => {
      if (!e?.updatedBy) return null;
      // The app crossed it off by itself: "Crossed off: picked by alliance 3 · 2 min ago".
      if (e.updatedBy === ALLIANCE_BOT) return e.lastAction ? `${e.lastAction} · ${relTime(e.updatedAt, now)}` : null;
      const name = e.updatedBy === meId ? "You" : (who.get(e.updatedBy) ?? "Someone");
      return `${name} ${describeAction(e.lastAction)} ${relTime(e.updatedAt, now)}`;
    };
    const make = (team: number, position: number | null): PickRowData => {
      const entry = list.byTeam.get(team) ?? null;
      const s = stats?.teams.get(team);
      return {
        team,
        name: names.get(team) ?? null,
        position,
        entry,
        cells: statCells(s, bundle?.epa[team]?.total),
        scouted: (s?.played ?? 0) > 0,
        notes: notesBy.get(team) ?? [],
        lastGame: lastGame.get(team) ?? null,
        changed: changed(entry),
        quiet: entry?.lastAction === "seeded",
        best: team === best,
      };
    };
    return {
      order,
      ranked: order.map((t, i) => make(t, i + 1)),
      unranked: list.unranked.filter((t) => !order.includes(t) && !list.byTeam.get(t)?.dnp).map((t) => make(t, null)),
      dnp: list.unranked.filter((t) => list.byTeam.get(t)?.dnp).map((t) => make(t, null)),
    };
  }, [list, bundle, members, notes, stats, pending, entries, dragging, meId, now]);

  const open = sheet && rows ? ([...rows.ranked, ...rows.unranked, ...rows.dnp].find((r) => r.team === sheet.team) ?? null) : null;

  const actions: SheetActions = useMemo(
    () => ({
      moveTo(index) {
        if (!eventKey || !sheet) return;
        const team = sheet.team;
        void moveTeam(eventKey, team, { index }, me).then((place) => {
          setSaid(`${team} moved to number ${place}`);
          toast.success(`${team} is number ${place}`);
        });
        setSheet(null);
      },
      unrank() {
        if (!eventKey || !sheet) return;
        const team = sheet.team;
        setSheet(null);
        void unrank(eventKey, team, me).then((old) => {
          if (!old) return;
          toast(`${team} taken off the list`, {
            action: { label: "Undo", onClick: () => void writeRanks(eventKey, [{ team, rank: old }], me, "added") },
          });
        });
      },
      mark(mark, on) {
        if (!eventKey || !sheet) return;
        const team = sheet.team;
        void setMark(eventKey, team, mark, on, me, { onAlliance: seats.has(team) }).then((old) => {
          if (mark !== "dnp" || !on) return;
          toast(`${team} moved to do not pick`, {
            action: {
              label: "Undo",
              onClick: () =>
                void setMark(eventKey, team, "dnp", false, me).then(() => {
                  if (old) void writeRanks(eventKey, [{ team, rank: old }], me, "added");
                }),
            },
          });
        });
      },
      async addNote(body) {
        if (eventKey && sheet) await addPickNote(eventKey, sheet.team, body, me);
      },
      deleteNote(note) {
        void setNoteDeleted(note.id, true).then(() =>
          toast("Note deleted", { action: { label: "Undo", onClick: () => void setNoteDeleted(note.id, false) } }),
        );
      },
    }),
    [eventKey, sheet, me, seats],
  );

  async function seed(teams: number[]) {
    if (!eventKey || !teams.length) return;
    await appendTeams(eventKey, teams, me, "seeded");
    toast.success(`Ranked ${teams.length} ${teams.length === 1 ? "team" : "teams"} by EPA. Drag to fix the order.`);
  }

  const lockButton =
    isLead && eventKey ? (
      <Button variant="secondary" onClick={() => void setPicksLock(eventKey, me, !lock)} aria-pressed={!!lock}>
        {lock ? <LockOpen strokeWidth={1.5} aria-hidden /> : <Lock strokeWidth={1.5} aria-hidden />}
        {lock ? "Unlock" : "Lock"}
      </Button>
    ) : null;

  if (loading || entries === undefined || !rows) return <Screen title="Pick list">{null}</Screen>;

  if (!eventKey) {
    return (
      <Screen title="Pick list">
        <Panel>
          <h2 className="text-[18px] leading-6 font-bold">No event yet</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {isLead ? "Pick the event first. The pick list is per event." : "A head scout picks the event. Your app follows on its own."}
          </p>
          {isLead && (
            <Button asChild className="mt-4">
              <Link href="/lead">Pick the event</Link>
            </Button>
          )}
        </Panel>
      </Screen>
    );
  }

  if (!bundle && !rows.ranked.length && !rows.unranked.length) {
    return (
      <Screen title="Pick list">
        <Panel>
          <h2 className="text-[18px] leading-6 font-bold">The event isn&rsquo;t on this phone yet</h2>
          <p className="mt-1 text-[14px] text-ink-2">Download it on Home to get the team list. The pick list fills in after.</p>
          <Button asChild className="mt-4">
            <Link href="/">Go to Home</Link>
          </Button>
        </Panel>
      </Screen>
    );
  }

  const ranked = rows.ranked;
  const crossed = ranked.filter((r) => r.entry?.picked).length;
  const lockedBy = lock ? (lock.by === member.id ? "You" : firstName(lock.name)) : null;

  return (
    <Screen title="Pick list" actions={lockButton} wide>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>

      {lock && (
        <Panel className="mb-4 flex items-start gap-3 py-4">
          <Lock className="mt-0.5 size-[18px] shrink-0 text-ink-3" strokeWidth={1.5} aria-hidden />
          <p className="text-[14px] text-ink-2">
            {isLead
              ? `${lockedBy} locked the order ${relTime(lock.at, now)}. Only head scouts can move teams or mark do not pick. Anyone can cross off picked teams.`
              : `${lockedBy} locked the order for alliance selection. You can still cross off picked teams and add notes.`}
          </p>
        </Panel>
      )}

      <AllianceStatus follow={follow} nexusKey={nexusKeyFor(eventKey, settings)} now={now} />

      {addDrag.preview && (
        <div className="pointer-events-none fixed inset-0 z-50">
          {addDrag.preview.line !== null && <div className="absolute inset-x-4 h-1 rounded-full bg-violet-fill lg:left-72" style={{ top: addDrag.preview.line }} />}
          <div className="figure absolute rounded-xl bg-violet-fill px-4 py-2 text-white shadow-[var(--shadow-float)]" style={{ left: Math.min(addDrag.preview.x + 12, window.innerWidth - 110), top: addDrag.preview.y - 46 }}>
            {addDrag.preview.team}
          </div>
        </div>
      )}
      <div data-rank-target className={addDrag.preview ? "rounded-[var(--radius-card)] ring-2 ring-violet" : undefined}>
      {ranked.length > 0 ? (
        <>
          <div className="mb-2 flex items-end px-1">
            <p className="tabular min-w-0 flex-1 text-[13px] text-ink-3">
              {ranked.length} ranked
              {crossed ? ` · ${crossed} crossed off` : ""}
            </p>
            <StatColumnHeads />
            {/* Lines the heads up with the columns: the picked box and menu, plus the row's padding. */}
            <span className="hidden w-[97px] shrink-0 xl:block" />
          </div>
          <ListFrame label="Pick list">
            {ranked.map((row) => (
              <PickRow
                key={row.team}
                row={row}
                rowRef={rowRef(row.team)}
                handle={canOrder ? handleProps(row.team, rows.order) : null}
                draggable={canOrder}
                dragging={dragging?.team === row.team}
                flash={flash.has(row.team)}
                canOrder={canOrder}
                onAdd={() => {}}
                onPicked={() => togglePicked(row.team, !row.entry?.picked)}
                onOpen={(focus) => setSheet({ team: row.team, focus })}
              />
            ))}
          </ListFrame>
        </>
      ) : (
        <Panel>
          <h2 className="text-[18px] leading-6 font-bold">Nobody&rsquo;s ranked yet</h2>
          {canOrder ? (
            <>
              <p className="mt-1 text-[14px] text-ink-2">
                Drag a team here by its + handle, tap + to add it, or start with EPA order.
              </p>
              <Button size="lg" className="mt-4" onClick={() => void seed(rows.unranked.map((r) => r.team))}>
                Rank by EPA
              </Button>
            </>
          ) : (
            <p className="mt-1 text-[14px] text-ink-2">The order is locked. A head scout can unlock it.</p>
          )}
        </Panel>
      )}

      </div>

      {rows.unranked.length > 0 && (
        <section className="mt-8" aria-label="Not ranked yet">
          <div className="mb-2 flex items-center gap-3 px-1">
            <h2 className="min-w-0 flex-1 text-[18px] leading-6 font-bold">
              Not ranked yet <span className="tabular text-ink-3">· {rows.unranked.length}</span>
            </h2>
            {canOrder && ranked.length > 0 && (
              <Button variant="secondary" onClick={() => void seed(rows.unranked.map((r) => r.team))}>
                Add all by EPA
              </Button>
            )}
          </div>
          <div className="mb-2 hidden justify-end pr-[101px] xl:flex">
            <StatColumnHeads />
          </div>
          <ListFrame label="Not ranked yet">
            {rows.unranked.map((row) => (
              <PickRow
                key={row.team}
                row={row}
                rowRef={rowRef(row.team)}
                handle={canOrder ? addDrag.bind(row.team, () => onDrop(row.team, rows.order.at(-1) ?? null)) : null}
                draggable={false}
                dragging={addDrag.preview?.team === row.team}
                flash={flash.has(row.team)}
                canOrder={canOrder}
                onAdd={() => onDrop(row.team, rows.order.at(-1) ?? null)}
                onPicked={() => togglePicked(row.team, !row.entry?.picked)}
                onOpen={(focus) => setSheet({ team: row.team, focus })}
              />
            ))}
          </ListFrame>
        </section>
      )}

      {rows.dnp.length > 0 && (
        <section className="mt-8" aria-label="Do not pick">
          <div className="mb-2 px-1">
            <h2 className="text-[18px] leading-6 font-bold">
              Do not pick <span className="tabular text-ink-3">· {rows.dnp.length}</span>
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-3">Off the ranking. Open a team and clear do not pick to rank it again.</p>
          </div>
          <ListFrame label="Do not pick">
            {rows.dnp.map((row) => (
              <PickRow
                key={row.team}
                row={row}
                rowRef={rowRef(row.team)}
                handle={null}
                draggable={false}
                dragging={false}
                flash={flash.has(row.team)}
                canOrder={false}
                onAdd={() => {}}
                onPicked={() => togglePicked(row.team, !row.entry?.picked)}
                onOpen={(focus) => setSheet({ team: row.team, focus })}
              />
            ))}
          </ListFrame>
        </section>
      )}

      <TeamSheet
        row={open}
        rankedCount={ranked.length}
        focus={sheet?.focus ?? "actions"}
        canOrder={canOrder}
        lockedBy={lockedBy}
        meId={member.id}
        isLead={isLead}
        now={now}
        actions={actions}
        onClose={() => setSheet(null)}
      />
    </Screen>
  );
}
