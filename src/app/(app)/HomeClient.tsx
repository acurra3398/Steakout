"use client";

import { BuddySays } from "@/components/buddy/say-store";
import { HandOff } from "@/components/lead/HandOff";
import { useMembers } from "@/components/lead/data";
import { matchTime } from "@/components/prescout/matches";
import { breakPlan } from "@/lib/breaks";
import { ringLeads } from "@/lib/relief/client";
import { countToday, homeLine } from "@/lib/buddy";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, Coffee } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { NexusHome } from "@/components/nexus/NexusHome";
import { Screen } from "@/components/shell/AppShell";
import { StationChip } from "@/components/team/ui";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { downloadEvent, useCurrentEvent } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { game } from "@/game";
import { compatibleReport, nextMatch, outstanding, played, sortMatches, stationLabel, stationOf, teamAt, teamName } from "@/lib/schedule";
import { newId } from "@/lib/model";
import type { Station } from "@/game/types";
import { save } from "@/lib/sync";
import { useNotes } from "@/components/prescout/data";
import { useMember } from "@/lib/session";
import { cn } from "@/lib/utils";

const OUR_TEAM = 686;

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5", className)}>{children}</section>
  );
}

/** Saves a relief request for the scout's next seat and rings the head scouts' phones. */
async function askRelief(o: {
  eventKey: string;
  seat: { matchKey: string; station: Station };
  team: number | null;
  member: { id: string; name: string };
  leadNames: string;
}) {
  const now = Date.now();
  try {
    await save("notes", {
      id: newId(), eventKey: o.eventKey, kind: "relief", matchKey: o.seat.matchKey, team: o.team, reportId: null,
      body: stationLabel(o.seat.station), authorId: o.member.id, authorName: o.member.name, createdAt: now, resolvedAt: null, deletedAt: null,
    });
  } catch {
    toast.error(`Couldn't save. Find ${o.leadNames} in person.`);
    return;
  }
  const reached = await ringLeads(o.seat.matchKey, o.seat.station);
  toast.success(
    reached
      ? `Sent to ${o.leadNames}. Stay in your seat until they say you're covered.`
      : `Saved. It reaches ${o.leadNames} once you're online, so tell them in person too.`,
  );
}

export function HomeClient() {
  const { member, isLead } = useMember();
  const { eventKey, bundle, loading } = useCurrentEvent();
  const relief = useNotes(eventKey, "relief");
  const members = useMembers();
  const [downloading, setDownloading] = useState(false);
  const [handingOff, setHandingOff] = useState(false);

  const assignments = useLiveQuery(
    async () =>
      eventKey
        ? (await db.assignments.where("eventKey").equals(eventKey).toArray()).filter(
            (a) => a.scoutId === member.id && !a.deletedAt,
          )
        : [],
    [eventKey, member.id],
  );
  const myReports = useLiveQuery(
    async () => (eventKey ? await db.reports.where("eventKey").equals(eventKey).filter((r) => r.scoutId === member.id && !r.deletedAt && compatibleReport(r,eventKey,game)).toArray() : []),
    [eventKey, member.id],
  );

  async function download() {
    if (!eventKey) return;
    setDownloading(true);
    try {
      await downloadEvent(eventKey);
      toast.success("Event saved to this device");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  }

  if (loading) return <Screen title="Home">{null}</Screen>;

  if (!eventKey) {
    return (
      <Screen title="Home">
        <Card>
          <h2 className="text-[18px] leading-6 font-bold">No event yet</h2>
          {isLead ? (
            <>
              <p className="mt-1 text-[14px] text-ink-2">Pick the event and everyone&rsquo;s app follows.</p>
              <Button asChild className="mt-4">
                <Link href="/lead">Pick the event</Link>
              </Button>
            </>
          ) : (
            <p className="mt-1 text-[14px] text-ink-2">A head scout picks the event. Your app follows on its own.</p>
          )}
        </Card>
      </Screen>
    );
  }

  if (!bundle) {
    return (
      <Screen title="Home">
        <Card>
          <h2 className="text-[18px] leading-6 font-bold">Download {eventKey}</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            Saves the teams, schedule and stats to this phone so scouting works without internet.
          </p>
          <Button className="mt-4" onClick={download} disabled={downloading}>
            {downloading ? "Downloading" : "Download event"}
          </Button>
        </Card>
      </Screen>
    );
  }

  const order = sortMatches(bundle.matches);
  const index = new Map(order.map((m, i) => [m.key, i]));
  const upcoming = outstanding(assignments ?? [], myReports ?? [])
    .filter((a) => {
      const m = bundle.matches.find((x) => x.key === a.matchKey);
      return m && !played(m);
    })
    .sort((a, b) => (index.get(a.matchKey) ?? 0) - (index.get(b.matchKey) ?? 0));
  const next = upcoming[0];
  const nextTbaMatch = next ? bundle.matches.find((m) => m.key === next.matchKey) : null;
  const nextTeam = nextTbaMatch && next ? teamAt(nextTbaMatch, next.station) : null;
  const ours = nextMatch(bundle, OUR_TEAM);
  const meeting = nextTeam && nextTeam !== OUR_TEAM && next ? order.slice((index.get(next.matchKey) ?? 0) + 1)
    .find(m => !played(m) && stationOf(m, nextTeam) && stationOf(m, OUR_TEAM)) : null;
  const ourStation = ours ? stationOf(ours, OUR_TEAM) : null;
  const unsent = (myReports ?? []).filter((r) => r.submittedAt && r.dirty).length;

  const submitted = (myReports ?? []).filter((r) => r.submittedAt);
  // Matches still to come for this scout: unplayed, and after the last one they sent (its score may not be in yet).
  const lastSent = Math.max(-1, ...submitted.map((r) => index.get(r.matchKey) ?? -1));
  const unplayed = order.filter((m, i) => !played(m) && i > lastSent);
  const breaks = breakPlan(unplayed, new Set(upcoming.map((a) => a.matchKey)));
  const tz = bundle.event.timezone;
  const backAt = breaks.now?.back ? matchTime(bundle.matches.find((m) => m.key === breaks.now!.back)!, tz) : null;
  const leads = (members ?? []).filter((m) => m.role === "lead" && !m.removedAt && m.id !== member.id);
  const leadNames = leads.length ? leads.map((m) => m.name.split(" ")[0]).join(" or ") : "the head scout";
  const myRelief = next ? relief?.find((n) => n.authorId === member.id && n.matchKey === next.matchKey) : undefined;
  const buddy = (turn: number) =>
    homeLine(
      {
        today: countToday(submitted.map((r) => r.submittedAt)),
        total: submitted.length,
        next: next ? matchLabel(next.matchKey) : null,
        breakUntil: breaks.now?.back ? matchLabel(breaks.now.back) : null,
        seed: next?.matchKey ?? String(submitted.length),
      },
      turn,
    );


  return (
    <Screen title="Up next">
      <div className="space-y-4">
        <BuddySays say={buddy} version={`${next?.matchKey}|${submitted.length}|${breaks.now?.back}`} />
        {breaks.now && (
          <Card className="border-good/30 bg-good-soft">
            <div className="flex items-start gap-3">
              <Coffee className="mt-0.5 size-6 shrink-0 text-good-ink" strokeWidth={2} aria-hidden />
              <div className="min-w-0">
                <p className="text-[22px] leading-7 font-extrabold text-good-ink">You&rsquo;re on break</p>
                <p className="mt-1 text-[15px] text-ink">
                  {breaks.now.back ? (
                    <>
                      Back for <span className="font-semibold">{matchLabel(breaks.now.back)}</span>
                      {backAt ? `, about ${backAt}` : ""}. {breaks.now.matches} {breaks.now.matches === 1 ? "match" : "matches"} off.
                    </>
                  ) : (
                    "Nothing else assigned."
                  )}
                </p>
              </div>
            </div>
          </Card>
        )}
        {next && nextTbaMatch ? (
          <Card className="border-brand-line bg-[linear-gradient(160deg,var(--color-brand-soft),var(--color-card)_75%)]">
            <p className="text-[14px] font-semibold text-brand-ink">Your next match</p>
            <div className="mt-2 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="figure text-[48px] leading-none text-ink">{matchLabel(next.matchKey)}</p>
                <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
                  <StationChip station={next.station}>{stationLabel(next.station)}</StationChip>
                  {nextTeam != null && (
                    <span>
                      <span className="figure text-[17px]">{nextTeam}</span>{" "}
                      <span className="font-medium text-ink-2">{teamName(bundle, nextTeam)}</span>
                      {meeting && <span className="mt-1 block text-sm">Watch their auto. They play {stationOf(meeting, nextTeam)?.slice(0, -1) === stationOf(meeting, OUR_TEAM)?.slice(0, -1) ? "with" : "against"} us in {matchLabel(meeting.key)}.</span>}
                    </span>
                  )}
                </p>
              </div>
              <Button asChild size="lg">
                <Link href={`/scout?match=${next.matchKey}&station=${next.station}`}>Scout it</Link>
              </Button>
            </div>
            {breaks.next && (
              <p className="mt-4 text-[14px] font-medium text-good-ink">
                {breaks.next.back
                  ? `Break after ${matchLabel(breaks.next.after)}: ${breaks.next.matches} ${breaks.next.matches === 1 ? "match" : "matches"} off, back for ${matchLabel(breaks.next.back)}.`
                  : `After ${matchLabel(breaks.next.after)} you're done for now.`}
              </p>
            )}
            {isLead ? (
              handingOff ? (
                <div className="mt-3 space-y-2">
                  <p className="text-[14px] font-semibold">Who takes {matchLabel(next.matchKey)}?</p>
                  <HandOff seat={next} by={member.id} onDone={() => setHandingOff(false)} />
                  <button type="button" className="min-h-11 text-[14px] text-ink-2 underline underline-offset-4" onClick={() => setHandingOff(false)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <button type="button" className="mt-2 min-h-11 text-[14px] text-ink-2 underline underline-offset-4" onClick={() => setHandingOff(true)}>
                  Hand off {matchLabel(next.matchKey)}
                </button>
              )
            ) : myRelief && !myRelief.resolvedAt ? (
              <p className="mt-3 text-[14px] text-ink-2">
                Asked {leadNames} to cover {matchLabel(next.matchKey)}. Stay in your seat until they say you&rsquo;re covered.
              </p>
            ) : (
              <button type="button" className="mt-2 min-h-11 text-left text-[14px] text-ink-2 underline underline-offset-4" onClick={() => void askRelief({ eventKey, seat: next, team: nextTeam, member, leadNames })}>
                Ask {leadNames} for relief in {matchLabel(next.matchKey)}
              </button>
            )}
            {upcoming.length > 1 && (
              <p className="tabular mt-4 border-t border-brand-line/60 pt-3 text-[13px] font-medium text-ink-2">
                Then {upcoming.slice(1, 4).map((a) => matchLabel(a.matchKey)).join(", ")}
                {upcoming.length > 4 ? ` and ${upcoming.length - 4} more` : ""}
              </p>
            )}
          </Card>
        ) : (
          <Card>
            <p className="text-[14px] font-semibold text-brand-ink">Your next match</p>
            <p className="mt-1 text-[15px]">Nothing assigned right now.</p>
            <Button asChild variant="secondary" className="mt-4">
              <Link href="/scout">Scout any robot</Link>
            </Button>
          </Card>
        )}

        {unsent > 0 && (
          <Card className="border-warn/30 bg-warn-soft">
            <p className="text-[15px]">
              <span className="figure">{unsent}</span> {unsent === 1 ? "report hasn't" : "reports haven't"} reached
              the team yet.
            </p>
            <p className="mt-1 text-[14px] text-ink-2">They send on their own once you&rsquo;re online. No signal? Show a code.</p>
            <Button asChild variant="secondary" className="mt-3">
              <Link href="/more#codes">Show as QR code</Link>
            </Button>
          </Card>
        )}

        {ours && ourStation && (
          <Link
            href={`/team?n=${OUR_TEAM}`}
            data-area="teams"
            className="flex items-center justify-between rounded-[var(--radius-card)] border border-line bg-card px-5 py-4 shadow-[var(--shadow-soft)] transition-colors hover:bg-area-soft"
          >
            <span>
              <span className="block text-[14px] font-semibold text-area-ink">686&rsquo;s next match</span>
              <span className="mt-1.5 flex items-center gap-2">
                <span className="figure text-[26px] leading-none">{matchLabel(ours.key)}</span>
                <StationChip station={ourStation}>{stationLabel(ourStation)}</StationChip>
              </span>
            </span>
            <ChevronRight className="size-5 text-area" strokeWidth={2} />
          </Link>
        )}
        <NexusHome />
      </div>
    </Screen>
  );
}
