"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useMemo } from "react";
import { Screen } from "@/components/shell/AppShell";
import { Loading, NoEventData } from "@/components/team/states";
import { Stat } from "@/components/team/ui";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { useCurrentEvent } from "@/lib/event";
import { noteMoments } from "@/lib/live-notes";
import { NoteClips } from "@/components/receipts/NoteClips";
import { accuracyText, MIN_CHECKS, scoreboard, type ScoreRow } from "@/lib/scoreboard";
import { useMember } from "@/lib/session";
import { useEventRecords, useEventStats } from "@/lib/use-stats";
import { cn } from "@/lib/utils";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Who has scouted what at this event, for everyone to see. */
export function ScoutsClient() {
  const { member } = useMember();
  const { eventKey, bundle } = useCurrentEvent();
  const records = useEventRecords(eventKey);
  const stats = useEventStats();
  const members = useLiveQuery(() => db.members.toArray(), []);

  const rows = useMemo(() => {
    if (!records || !members) return null;
    return scoreboard({
      members,
      reports: records.reports,
      pit: records.pit,
      notes: records.notes,
      accuracy: stats?.scoutAccuracy ?? [],
    });
  }, [records, members, stats]);

  if (eventKey === undefined || records === undefined || members === undefined || bundle === undefined) {
    return (
      <Screen title="Scoreboard">
        <Loading />
      </Screen>
    );
  }
  if (!eventKey || !rows) {
    return (
      <Screen title="Scoreboard">
        <NoEventData eventKey={eventKey} />
      </Screen>
    );
  }

  const total = rows.reduce((a, r) => ({ matches: a.matches + r.matches, pit: a.pit + r.pit, notes: a.notes + r.notes }), {
    matches: 0,
    pit: 0,
    notes: 0,
  });
  const clips = noteMoments((stats?.reports ?? []).filter(r => !r.discarded).sort((a,b) => b.createdAt - a.createdAt)).slice(0,3);
  const me = rows.find((r) => r.scoutId === member.id);
  const eventName = bundle ? bundle.event.short_name || bundle.event.name : eventKey;

  return (
    <Screen title="Scoreboard">
      <div className="space-y-4">
        <section className="rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-soft)]">
          <h2 className="text-[18px] leading-6 font-bold">{eventName} so far</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {rows.length === 1 ? "1 person has scouted here so far." : rows.length ? `${rows.length} people have scouted here so far.` : "Nobody has scouted here yet."}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Stat label="Matches" value={String(total.matches)} hue="cyan" />
            <Stat label="Pit reports" value={String(total.pit)} hue="orange" />
            <Stat label="Notes" value={String(total.notes)} hue="violet" />
          </div>
        </section>

        {clips.length > 0 && <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-bold">Moments our scouts spotted</h2>
          <NoteClips notes={clips} />
        </section>}
        {!me && (
          <section className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-card p-5">
            <h2 className="text-[16px] leading-6 font-bold">You&rsquo;re not on the board yet</h2>
            <p className="mt-1 text-[14px] text-ink-2">Scout a match, fill in a pit form or leave a note on a team and you&rsquo;ll show up here.</p>
            <Button asChild variant="secondary" className="mt-3">
              <Link href="/scout">Go to Scout</Link>
            </Button>
          </section>
        )}

        {rows.length > 0 && (
          <section aria-label="Scouts">
            <ol className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)]">
              {rows.map((r) => (
                <ScoutRow key={r.scoutId} row={r} mine={r.scoutId === member.id} />
              ))}
            </ol>
            <p className="mt-3 px-1 text-[13px] text-ink-3">
              In order of matches scouted, then pit reports, then notes. Tower agreement compares auto and endgame climbs with TBA. It appears after {MIN_CHECKS} checks.
            </p>
          </section>
        )}
      </div>
    </Screen>
  );
}

const PODIUM = ["bg-gold-fill text-ink", "bg-violet-fill text-white", "bg-cyan-fill text-white"];

function ScoutRow({ row, mine }: { row: ScoreRow; mine: boolean }) {
  const parts = [
    plural(row.matches, "match", "matches"),
    row.pit ? plural(row.pit, "pit report") : null,
    row.notes ? plural(row.notes, "note") : null,
  ].filter(Boolean);
  const rate = row.accuracy ? row.accuracy.agreed / row.accuracy.checks : null;
  return (
    <li
      aria-current={mine ? "true" : undefined}
      className={cn("flex items-start gap-3 px-4 py-3.5", mine && "bg-area-soft")}
    >
      <span
        className={cn(
          "figure flex size-9 shrink-0 items-center justify-center rounded-[10px] text-[16px]",
          PODIUM[row.place - 1] ?? "bg-raised text-ink-2",
        )}
        aria-label={`Number ${row.place}`}
      >
        {row.place}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 text-[16px] leading-6 font-semibold">
          <span className="truncate">{row.name}</span>
          {mine && (
            <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-area-fill px-2.5 text-[12px] font-semibold text-area-on">
              You
            </span>
          )}
        </p>
        <p className="tabular text-[14px] text-ink-2">{parts.join(" · ")}</p>
        <p className={cn("tabular mt-0.5 flex items-center gap-1.5 text-[13px]", row.accuracy ? "text-ink-2" : "text-ink-3")}>
          {rate !== null && (
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", rate >= 0.85 ? "bg-good" : rate >= 0.7 ? "bg-warn" : "bg-ink-3")} />
          )}
          {accuracyText(row).replace("Accuracy", "Tower agreement").replace("Matches TBA", "Tower matches TBA")}
        </p>
      </div>
    </li>
  );
}
