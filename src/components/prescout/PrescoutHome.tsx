"use client";

import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, CardTitle, plural, SearchBox, Segments } from "@/components/pit/parts";
import { matchesSearch, OUR_TEAM } from "@/components/pit/pit";
import { Button } from "@/components/ui/button";
import { matchLabel } from "@/lib/format";
import type { Member, Note } from "@/lib/model";
import type { EventBundle, TbaMatch } from "@/lib/tba/types";
import { cn } from "@/lib/utils";
import { giveMatch, useMembers, useNotes, usePrescout, type PrescoutIndex } from "./data";
import { matchTime, sides, upcomingFor } from "./matches";
import { ScoutPicker } from "./ScoutPicker";
import { SplitTeams } from "./SplitTeams";

export type PrescoutTab = "teams" | "briefs" | "split";

/** /prescout: your teams, our match briefs, and (head scouts) the split. */
export function PrescoutHome({
  tab,
  eventKey,
  bundle,
  member,
  isLead,
}: {
  tab: PrescoutTab;
  eventKey: string;
  bundle: EventBundle;
  member: Member;
  isLead: boolean;
}) {
  const index = usePrescout(eventKey);
  const members = useMembers();
  const show: PrescoutTab = tab === "split" && !isLead ? "teams" : tab;

  const items = [
    { href: "/prescout", label: "Your teams", active: show === "teams" },
    { href: "/prescout?tab=briefs", label: "Match briefs", active: show === "briefs" },
    ...(isLead ? [{ href: "/prescout?tab=split", label: "Split", active: show === "split" }] : []),
  ];

  return (
    <div className="space-y-4">
      <Segments items={items} />
      {index && members && (
        <>
          {show === "teams" && <YourTeams eventKey={eventKey} bundle={bundle} member={member} isLead={isLead} index={index} />}
          {show === "briefs" && (
            <Briefs eventKey={eventKey} bundle={bundle} member={member} isLead={isLead} index={index} members={members} />
          )}
          {show === "split" && <SplitTeams eventKey={eventKey} bundle={bundle} index={index} members={members} />}
        </>
      )}
    </div>
  );
}

function notesByTeam(notes: Note[] | undefined) {
  const all = new Map<number, number>();
  const authors = new Map<number, Set<string>>();
  for (const n of notes ?? []) {
    if (n.team == null) continue;
    all.set(n.team, (all.get(n.team) ?? 0) + 1);
    const s = authors.get(n.team) ?? new Set<string>();
    s.add(n.authorId);
    authors.set(n.team, s);
  }
  return { all, authors };
}

function YourTeams({
  eventKey,
  bundle,
  member,
  isLead,
  index,
}: {
  eventKey: string;
  bundle: EventBundle;
  member: Member;
  isLead: boolean;
  index: PrescoutIndex;
}) {
  const notes = useNotes(eventKey, "prescout");
  const [query, setQuery] = useState("");
  const { all, authors } = useMemo(() => notesByTeam(notes), [notes]);

  const byNumber = new Map(bundle.teams.map((t) => [t.team_number, t]));
  const mine = [...index.byTeam.values()]
    .filter((r) => r.scoutId === member.id && r.team != null)
    .map((r) => r.team!)
    .sort((a, b) => a - b);
  const noted = mine.filter((t) => authors.get(t)?.has(member.id)).length;
  const myBriefs = upcomingFor(bundle, OUR_TEAM).filter((m) => index.byMatch.get(m.key)?.scoutId === member.id);
  const found = query.trim()
    ? bundle.teams
        .filter((t) => t.team_number !== OUR_TEAM && matchesSearch(t, query))
        .sort((a, b) => a.team_number - b.team_number)
        .slice(0, 8)
    : [];

  return (
    <div className="space-y-4">
      {myBriefs.length > 0 && (
        <Card>
          <CardTitle aside={plural(myBriefs.length, "match", "matches")}>Your match briefs</CardTitle>
          <div className="mt-3 flex flex-wrap gap-2">
            {myBriefs.map((m) => (
              <Button key={m.key} asChild variant="secondary" className="font-mono">
                <Link href={`/prescout?m=${m.key}`}>{matchLabel(m.key)}</Link>
              </Button>
            ))}
          </div>
        </Card>
      )}

      {mine.length === 0 ? (
        <Card>
          <CardTitle>No teams for you yet</CardTitle>
          <p className="mt-1 text-[14px] text-ink-2">
            {isLead
              ? "Split the event's teams between your pre-scouts. Everyone sees their own here."
              : "The head scout splits the event's teams between pre-scouts. Yours show up here."}
          </p>
          {isLead && (
            <Button asChild size="lg" className="mt-4">
              <Link href="/prescout?tab=split">Split the teams</Link>
            </Button>
          )}
        </Card>
      ) : (
        <section>
          <p className="tabular mb-2 text-[13px] text-ink-3">
            {plural(mine.length, "team")} · you have notes on {noted}
          </p>
          <TeamRows
            teams={mine.map((t) => ({
              team: t,
              name: byNumber.get(t)?.nickname ?? "",
              epa: bundle.epa[t]?.total ?? null,
              notes: all.get(t) ?? 0,
              done: Boolean(authors.get(t)?.has(member.id)),
            }))}
          />
        </section>
      )}

      <Card>
        <CardTitle>Any team</CardTitle>
        <div className="mt-3">
          <SearchBox value={query} onChange={setQuery} placeholder="Team number or name" label="Find any team" />
        </div>
        {query.trim() !== "" &&
          (found.length ? (
            <div className="mt-3">
              <TeamRows
                flat
                teams={found.map((t) => ({
                  team: t.team_number,
                  name: t.nickname,
                  epa: bundle.epa[t.team_number]?.total ?? null,
                  notes: all.get(t.team_number) ?? 0,
                  done: false,
                }))}
              />
            </div>
          ) : (
            <p className="mt-3 text-[14px] text-ink-3">No team matches that.</p>
          ))}
      </Card>
    </div>
  );
}

function TeamRows({
  teams,
  flat,
}: {
  teams: { team: number; name: string; epa: number | null; notes: number; done: boolean }[];
  flat?: boolean;
}) {
  return (
    <ul className={cn("divide-y divide-line", !flat && "overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)]")}>
      {teams.map((t) => (
        <li key={t.team}>
          <Link
            href={`/prescout?n=${t.team}`}
            className={cn("flex min-h-16 items-center gap-3 py-2.5 transition-colors hover:bg-raised", flat ? "px-1" : "px-4")}
          >
            <span className="figure w-16 shrink-0 text-[20px]">{t.team}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{t.name}</span>
              <span className="tabular block truncate text-[13px] text-ink-3">
                {[t.epa != null ? `EPA ${t.epa.toFixed(1)}` : null, t.notes ? plural(t.notes, "note") : "No notes yet"]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {t.done ? (
              <Check className="size-[18px] shrink-0 text-good" strokeWidth={2} aria-label="You have notes" />
            ) : (
              <ChevronRight className="size-[18px] shrink-0 text-ink-3" strokeWidth={1.5} aria-hidden />
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Briefs({
  eventKey,
  bundle,
  member,
  isLead,
  index,
  members,
}: {
  eventKey: string;
  bundle: EventBundle;
  member: Member;
  isLead: boolean;
  index: PrescoutIndex;
  members: Member[];
}) {
  const notes = useNotes(eventKey, "brief");
  const [giving, setGiving] = useState<TbaMatch | null>(null);
  const inEvent = bundle.teams.some((t) => t.team_number === OUR_TEAM);
  const upcoming = upcomingFor(bundle, OUR_TEAM);
  const noteCount = new Map<string, number>();
  for (const n of notes ?? []) if (n.matchKey) noteCount.set(n.matchKey, (noteCount.get(n.matchKey) ?? 0) + 1);

  if (!inEvent || upcoming.length === 0) {
    return (
      <Card>
        <CardTitle>{inEvent ? "No matches left" : `${OUR_TEAM} isn't at this event`}</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          {inEvent
            ? `Briefs are for ${OUR_TEAM}'s upcoming matches. None are left on the schedule.`
            : `Briefs are for ${OUR_TEAM}'s upcoming matches.`}
        </p>
      </Card>
    );
  }

  const nameOf = (id: string) => (id === member.id ? "You" : (members.find((m) => m.id === id)?.name ?? "Someone who left"));

  return (
    <div className="space-y-2">
      <p className="tabular text-[13px] text-ink-3">
        {plural(upcoming.length, "match", "matches")} left for {OUR_TEAM}
      </p>
      <ul className="space-y-2">
        {upcoming.map((m) => {
          const s = sides(m, OUR_TEAM)!;
          const owner = index.byMatch.get(m.key);
          const count = noteCount.get(m.key) ?? 0;
          return (
            <li key={m.key} className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)]">
              <Link href={`/prescout?m=${m.key}`} className="block px-4 pt-3 pb-2 transition-colors hover:bg-raised">
                <div className="flex items-baseline gap-3">
                  <span className="tabular font-mono text-[17px]">{matchLabel(m.key)}</span>
                  <span className="tabular text-[13px] text-ink-3">{matchTime(m, bundle.event.timezone)}</span>
                  <AllianceTag color={s.color} className="ml-auto" />
                </div>
                <p className="tabular mt-1.5 font-mono text-[14px]">
                  <span className="font-sans text-ink-3">With </span>
                  <span className={s.color === "red" ? "text-red-ink" : "text-blue-ink"}>{s.partners.join(" ")}</span>
                  <span className="font-sans text-ink-3"> against </span>
                  <span className={s.color === "red" ? "text-blue-ink" : "text-red-ink"}>{s.opponents.join(" ")}</span>
                </p>
              </Link>
              <div className="flex min-h-11 items-center gap-2 border-t border-line pr-1 pl-4">
                <p className="tabular min-w-0 flex-1 truncate text-[13px] text-ink-2">
                  {owner ? nameOf(owner.scoutId) : "Nobody on it"}
                  <span className="text-ink-3"> · {count ? plural(count, "note") : "no notes"}</span>
                </p>
                {isLead && (
                  <Button variant="ghost" className="text-ink-2" onClick={() => setGiving(m)}>
                    {owner ? "Change" : "Give to"}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {isLead && (
        <ScoutPicker
          open={giving != null}
          onOpenChange={(o) => !o && setGiving(null)}
          title={
            <>
              Give the <span className="tabular font-mono">{giving ? matchLabel(giving.key) : ""}</span> brief to
            </>
          }
          members={members}
          current={giving ? (index.byMatch.get(giving.key)?.scoutId ?? null) : null}
          onPick={(id) => giving && void giveMatch(eventKey, index.rows, giving.key, id)}
        />
      )}
    </div>
  );
}

/** "Red" or "Blue" in the alliance's color. */
export function AllianceTag({ color, className }: { color: "red" | "blue"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-md px-2 text-[12px]",
        color === "red" ? "bg-red-soft text-red-ink" : "bg-blue-soft text-blue-ink",
        className,
      )}
    >
      {color === "red" ? "Red" : "Blue"}
    </span>
  );
}
