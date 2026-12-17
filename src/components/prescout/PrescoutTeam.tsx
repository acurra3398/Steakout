"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ChevronDown, Play } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, CardTitle, plural } from "@/components/pit/parts";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { matchLabel } from "@/lib/format";
import type { Member } from "@/lib/model";
import { sortMatches } from "@/lib/schedule";
import type { EventBundle, TbaEvent, TbaMatch } from "@/lib/tba/types";
import { cn } from "@/lib/utils";
import { matchVideoPlan, tbaVideoFor } from "@/lib/video";
import { giveTeam, useMembers, usePrescout } from "./data";
import { eventDates, record, resultFor, youtubeUrl } from "./matches";
import { NotesPanel } from "./NotesPanel";
import { ScoutPicker } from "./ScoutPicker";

/** /prescout?n=254: one team's EPA, season so far with match videos, and pre-scout notes. */
export function PrescoutTeam({
  eventKey,
  bundle,
  team,
  member,
  isLead,
}: {
  eventKey: string;
  bundle: EventBundle;
  team: number;
  member: Member;
  isLead: boolean;
}) {
  const index = usePrescout(eventKey);
  const members = useMembers();
  const [giving, setGiving] = useState(false);
  const owner = index?.byTeam.get(team) ?? null;
  const ownerName = owner
    ? owner.scoutId === member.id
      ? "Yours to pre-scout"
      : `${members?.find((m) => m.id === owner.scoutId)?.name ?? "Someone"} is pre-scouting this team`
    : "Nobody has this team";

  return (
    <div className="space-y-4">
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
        <p className="min-w-0 flex-1 text-[14px] text-ink-2">{index ? ownerName : ""}</p>
        {isLead && index && members && (
          <Button variant="secondary" onClick={() => setGiving(true)}>
            {owner ? "Give to someone else" : "Give to"}
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="secondary" size="lg">
          <Link href={`/team?n=${team}`}>Stats and clips</Link>
        </Button>
        <Button asChild variant="secondary" size="lg">
          <Link href={`/pit?n=${team}`}>Pit</Link>
        </Button>
      </div>

      <EpaCard bundle={bundle} team={team} />
      <SeasonCard bundle={bundle} team={team} />
      <NotesPanel
        eventKey={eventKey}
        kind="prescout"
        team={team}
        member={member}
        isLead={isLead}
        title="Pre-scout notes"
        placeholder="What did you see in their matches? Strengths, weak spots, what to ask in the pits"
        empty="No notes on this team yet."
      />

      {isLead && index && members && (
        <ScoutPicker
          open={giving}
          onOpenChange={setGiving}
          title={
            <>
              Give <span className="tabular font-mono">{team}</span> to
            </>
          }
          members={members}
          current={owner?.scoutId ?? null}
          detail={(id) => {
            const n = [...index.byTeam.values()].filter((r) => r.scoutId === id).length;
            return n ? plural(n, "team") : null;
          }}
          onPick={(id) => void giveTeam(eventKey, index.rows, team, id)}
        />
      )}
    </div>
  );
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

/** Statbotics EPA, or our own estimate, with its rank among this event's teams. */
export function EpaCard({ bundle, team }: { bundle: EventBundle; team: number }) {
  const epa = bundle.epa[team];
  const any = Object.keys(bundle.epa).length > 0;
  if (!epa) {
    return (
      <Card>
        <CardTitle>EPA</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          {any
            ? "No EPA for this team yet."
            : "No EPA yet. Statbotics has no numbers for this season until teams start playing."}
        </p>
      </Card>
    );
  }
  const here = bundle.teams.map((t) => bundle.epa[t.team_number]?.total).filter((x): x is number => x != null);
  const rank = here.filter((x) => x > epa.total).length + 1;
  const parts = [
    { label: "Auto", value: epa.auto },
    { label: "Teleop", value: epa.teleop },
    { label: "End game", value: epa.endgame },
  ];
  return (
    <Card>
      <CardTitle aside={epa.source === "statbotics" ? "From Statbotics" : "Our estimate from TBA scores"}>EPA</CardTitle>
      <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <p className="tabular font-mono text-[28px] leading-8">{epa.total.toFixed(1)}</p>
          <p className="tabular text-[13px] text-ink-3">
            {ordinal(rank)} of {here.length} here
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-x-6">
          {parts.map((p) => (
            <div key={p.label}>
              <dt className="text-[12px] text-ink-3">{p.label}</dt>
              <dd className="tabular font-mono text-[17px]">{p.value == null ? "–" : p.value.toFixed(1)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}

interface EventBlock {
  event: TbaEvent;
  current: boolean;
  played: TbaMatch[];
  left: number;
}

/** This season so far: every event, its record, and each played match with a video link. */
function SeasonCard({ bundle, team }: { bundle: EventBundle; team: number }) {
  const year = bundle.event.year;
  const season = useLiveQuery(async () => (await db.seasons.get([team, year])) ?? null, [team, year]);
  const marks = useLiveQuery(
    async () => (await db.videos.where("eventKey").equals(bundle.key).toArray()).filter((v) => !v.deletedAt),
    [bundle.key],
  );
  const plan = useMemo(
    () =>
      matchVideoPlan(
        bundle,
        (marks ?? []).map((v) => ({ matchKey: v.matchKey, videoId: v.videoId, startSeconds: v.startSeconds, source: v.source })),
      ),
    [bundle, marks],
  );

  const blocks = useMemo<EventBlock[]>(() => {
    const events = new Map<string, TbaEvent>();
    for (const e of season?.events ?? []) events.set(e.key, e);
    events.set(bundle.key, bundle.event);
    const theirs = (m: TbaMatch) => resultFor(m, team) != null;
    return [...events.values()]
      .map((event) => {
        const current = event.key === bundle.key;
        // This event's matches come from the event download, which is fresher.
        const all = sortMatches((current ? bundle.matches : (season?.matches ?? [])).filter((m) => m.event_key === event.key && theirs(m)));
        const played = all.filter((m) => resultFor(m, team)?.result != null);
        return { event, current, played, left: all.length - played.length };
      })
      .filter((b) => b.current || b.played.length > 0 || b.left > 0)
      .sort((a, b) => (b.event.start_date ?? "").localeCompare(a.event.start_date ?? ""));
  }, [season, bundle, team]);

  const [open, setOpen] = useState<Set<string> | null>(null);
  if (season === undefined || marks === undefined) return null;
  const opened = open ?? new Set(blocks.filter((b) => b.played.length).slice(0, 1).map((b) => b.event.key));
  const toggle = (key: string) => {
    const next = new Set(opened);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setOpen(next);
  };

  const others = blocks.filter((b) => !b.current).length;
  const total = record(
    blocks.flatMap((b) => b.played),
    team,
  );
  const videoFor = (m: TbaMatch, current: boolean) => {
    if (current && plan[m.key]) return youtubeUrl(plan[m.key].videoId, plan[m.key].startSeconds);
    const v = tbaVideoFor(m);
    return v ? youtubeUrl(v.videoId, v.t) : null;
  };

  return (
    <Card>
      <CardTitle aside={total.wins + total.losses + total.ties ? `${total.wins}-${total.losses}-${total.ties} this season` : undefined}>
        This season
      </CardTitle>
      <p className="mt-1 text-[14px] text-ink-2">
        {season === null
          ? "The rest of their season isn't on this phone yet. It downloads with the event when there's internet."
          : others
            ? `${plural(others, "other event")} before this one.`
            : "No other events this season yet."}
      </p>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {blocks.map((b) => {
          const r = record(b.played, team);
          const isOpen = opened.has(b.event.key);
          const withVideo = b.played.filter((m) => videoFor(m, b.current)).length;
          return (
            <li key={b.event.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(b.event.key)}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">
                    {b.current ? "This event" : b.event.short_name || b.event.name}
                  </span>
                  <span className="tabular block truncate text-[13px] text-ink-3">
                    {[
                      eventDates(b.event.start_date, b.event.end_date),
                      b.played.length ? plural(b.played.length, "match", "matches") : "Not played yet",
                      b.played.length ? `${withVideo} with video` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                {b.played.length > 0 && (
                  <span className="tabular shrink-0 font-mono text-[15px]">
                    {r.wins}-{r.losses}-{r.ties}
                  </span>
                )}
                <ChevronDown
                  className={cn("size-[18px] shrink-0 text-ink-3 transition-transform duration-150", isOpen && "rotate-180")}
                  strokeWidth={1.5}
                  aria-hidden
                />
              </button>
              {isOpen && (
                <div className="pb-3">
                  {b.played.length > 0 && (
                    <ul className="space-y-1">
                      {b.played.map((m) => (
                        <MatchRow key={m.key} match={m} team={team} video={videoFor(m, b.current)} />
                      ))}
                    </ul>
                  )}
                  {b.left > 0 && (
                    <p className="tabular pt-2 text-[13px] text-ink-3">{plural(b.left, "more match", "more matches")} to play</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function MatchRow({ match, team, video }: { match: TbaMatch; team: number; video: string | null }) {
  const r = resultFor(match, team)!;
  return (
    <li className="flex min-h-11 items-center gap-3">
      <span
        className={cn("size-2 shrink-0 rounded-full", r.color === "red" ? "bg-red" : "bg-blue")}
        aria-label={r.color === "red" ? "Red alliance" : "Blue alliance"}
        role="img"
      />
      <span className="tabular w-16 shrink-0 font-mono text-[15px]">{matchLabel(match.key)}</span>
      <span
        className={cn(
          "tabular w-4 shrink-0 text-[15px]",
          r.result === "W" ? "text-good-ink" : r.result === "L" ? "text-bad-ink" : "text-ink-2",
        )}
      >
        {r.result}
      </span>
      <span className="tabular min-w-0 flex-1 font-mono text-[14px] text-ink-2">
        {r.ours}–{r.theirs}
      </span>
      {video ? (
        <Button asChild variant="secondary">
          <a href={video} target="_blank" rel="noopener noreferrer">
            <Play className="size-[18px]" strokeWidth={1.5} />
            Watch
          </a>
        </Button>
      ) : (
        <span className="text-[13px] text-ink-3">No video</span>
      )}
    </li>
  );
}
