"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { stationName } from "@/lib/nexus/message";
import { nexusTeamAt } from "@/lib/nexus/normalize";
import { useNextUp, type NextUpBanner } from "@/lib/nexus/use-next-up";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { asOf, NexusLink } from "./parts";

/** "Q43 starts in about 12 min", "Q43 is on the field". */
export function bannerHeadline(n: NextUpBanner): { short: string; rest: string } {
  const short = n.match.short.replace(/ replay$/, "");
  if (n.match.status && /field/i.test(n.match.status)) return { short, rest: "is on the field" };
  if (n.startAt == null) return { short, rest: "is queuing" };
  const min = Math.ceil((n.startAt - n.now) / 60_000);
  return { short, rest: min <= 1 ? "starts any minute" : `starts in about ${min} min` };
}

/**
 * While the app is open: "Q43 starts in about 12 min · you're Blue 3 · Scout it",
 * pinned above the tab bar. Shows inside the head scout's heads-up time or once
 * the match is queuing, from the last Nexus status this phone has (so it works
 * offline too). Goes in AppShell, after the page.
 */
export function NexusBanner() {
  const me = useMe();
  if (me.status !== "member") return null;
  return <Banner memberId={me.member.id} />;
}

function Banner({ memberId }: { memberId: string }) {
  const next = useNextUp(memberId);
  if (!next) return null;
  const { short, rest } = bannerHeadline(next);
  const station = next.assignment.station;
  const team = nexusTeamAt(next.match, station);
  const href = `/scout?match=${encodeURIComponent(next.assignment.matchKey)}&station=${station}`;
  return (
    <>
      {/* Room at the end of the page so the banner never covers the last card. */}
      <div aria-hidden className="h-28" />
      <div data-area="scout" className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-30 px-4 sm:px-6 lg:bottom-4 lg:left-60 lg:px-8">
        <div
          role="status"
          className="mx-auto flex max-w-3xl items-center gap-2 rounded-[var(--radius-card)] border border-brand-line bg-card p-3 shadow-[var(--shadow-float)] sm:gap-3"
        >
          <span aria-hidden className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft min-[460px]:flex">
            <span className="size-2.5 rounded-full bg-brand" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] leading-5 font-semibold">
              <span className="tabular font-mono font-bold text-brand-ink">{short}</span> {rest}
            </p>
            <p className="tabular text-[13px] leading-[18px] text-ink-2">
              <span className={cn("font-semibold", station.startsWith("red") ? "text-red-ink" : "text-blue-ink")}>
                You&rsquo;re {stationName(station)}
              </span>
              {team && <> · {team}</>}
              <span className="inline-block text-ink-3">
                {" · "}
                <NexusLink eventKey={next.status.eventKey} /> {asOf(next.status.dataAsOf, next.now)}
              </span>
            </p>
          </div>
          <Button asChild>
            <Link href={href}>Scout it</Link>
          </Button>
        </div>
      </div>
    </>
  );
}
