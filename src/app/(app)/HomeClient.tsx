"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CheckinCard } from "@/components/lead/CheckinCard";
import { MyDaysCard } from "@/components/days/MyDaysCard";
import { NexusHome } from "@/components/nexus/NexusHome";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { downloadEvent, useCurrentEvent } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { nextMatch, played, sortMatches, stationLabel, stationOf, teamAt, teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import { cn } from "@/lib/utils";

const OUR_TEAM = 686;

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-line bg-card p-5", className)}>{children}</section>
  );
}

export function HomeClient() {
  const { member, isLead } = useMember();
  const { eventKey, bundle, loading } = useCurrentEvent();
  const [downloading, setDownloading] = useState(false);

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
    async () => (eventKey ? await db.reports.where("eventKey").equals(eventKey).filter((r) => r.scoutId === member.id).toArray() : []),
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
          <h2 className="text-[17px] font-medium">No event yet</h2>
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
          <h2 className="text-[17px] font-medium">Download {eventKey}</h2>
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
  const scouted = new Set((myReports ?? []).filter((r) => r.submittedAt).map((r) => `${r.matchKey}:${r.station}`));
  const upcoming = (assignments ?? [])
    .filter((a) => !scouted.has(`${a.matchKey}:${a.station}`))
    .filter((a) => {
      const m = bundle.matches.find((x) => x.key === a.matchKey);
      return m && !played(m);
    })
    .sort((a, b) => (index.get(a.matchKey) ?? 0) - (index.get(b.matchKey) ?? 0));
  const next = upcoming[0];
  const nextTbaMatch = next ? bundle.matches.find((m) => m.key === next.matchKey) : null;
  const nextTeam = nextTbaMatch && next ? teamAt(nextTbaMatch, next.station) : null;
  const ours = nextMatch(bundle, OUR_TEAM);
  const ourStation = ours ? stationOf(ours, OUR_TEAM) : null;
  const unsent = (myReports ?? []).filter((r) => r.submittedAt && r.dirty).length;

  return (
    <Screen title="Up next">
      <div className="space-y-4">
        <CheckinCard eventKey={eventKey} place="top" />
        <MyDaysCard />
        {next && nextTbaMatch ? (
          <Card>
            <p className="text-[13px] text-ink-3">Your next match</p>
            <div className="mt-2 flex items-end justify-between gap-4">
              <div>
                <p className="tabular font-mono text-[28px] leading-none">{matchLabel(next.matchKey)}</p>
                <p className="mt-2 text-[15px]">
                  <span className={next.station.startsWith("red") ? "text-red-ink" : "text-blue-ink"}>
                    {stationLabel(next.station)}
                  </span>
                  {nextTeam != null && (
                    <>
                      {" · "}
                      <span className="tabular font-medium">{nextTeam}</span>{" "}
                      <span className="text-ink-2">{teamName(bundle, nextTeam)}</span>
                    </>
                  )}
                </p>
              </div>
              <Button asChild size="lg">
                <Link href={`/scout?match=${next.matchKey}&station=${next.station}`}>Scout it</Link>
              </Button>
            </div>
            {upcoming.length > 1 && (
              <p className="tabular mt-4 text-[13px] text-ink-3">
                Then {upcoming.slice(1, 4).map((a) => matchLabel(a.matchKey)).join(", ")}
                {upcoming.length > 4 ? ` and ${upcoming.length - 4} more` : ""}
              </p>
            )}
          </Card>
        ) : (
          <Card>
            <p className="text-[13px] text-ink-3">Your next match</p>
            <p className="mt-1 text-[15px]">Nothing assigned right now.</p>
            <Button asChild variant="secondary" className="mt-4">
              <Link href="/scout">Scout any robot</Link>
            </Button>
          </Card>
        )}

        {unsent > 0 && (
          <Card className="border-warn/30 bg-warn-soft">
            <p className="text-[15px]">
              <span className="tabular font-medium">{unsent}</span> {unsent === 1 ? "report hasn't" : "reports haven't"} reached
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
            className="flex items-center justify-between rounded-[var(--radius-card)] border border-line bg-card px-5 py-4 transition-colors hover:bg-raised"
          >
            <span>
              <span className="block text-[13px] text-ink-3">686&rsquo;s next match</span>
              <span className="tabular mt-1 block font-mono text-[17px]">
                {matchLabel(ours.key)}{" "}
                <span className={cn("font-sans text-[14px]", ourStation.startsWith("red") ? "text-red-ink" : "text-blue-ink")}>
                  {stationLabel(ourStation)}
                </span>
              </span>
            </span>
            <ChevronRight className="size-[18px] text-ink-3" strokeWidth={1.5} />
          </Link>
        )}
        <NexusHome />
        <CheckinCard eventKey={eventKey} place="bottom" />
      </div>
    </Screen>
  );
}
