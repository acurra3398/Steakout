"use client";

import Link from "next/link";
import { PitAddress } from "@/components/pit/parts";
import { Button } from "@/components/ui/button";
import { matchLabel, relTime } from "@/lib/format";
import { nextMatch, stationLabel, stationOf } from "@/lib/schedule";
import type { TeamStats } from "@/lib/stats";
import type { EventBundle } from "@/lib/tba/types";
import { formatNumber } from "./metric-view";
import { matchTime } from "./UpcomingCard";
import { Meta, Panel, Stat, StationText } from "./ui";

/** Where the EPA came from and how fresh it is. */
export function epaNote(bundle: EventBundle, team: number, now: number): string {
  const epa = bundle.epa[team];
  if (!epa) return "Statbotics not updated yet";
  if (epa.source === "steakout") return "EPA is our own estimate while Statbotics is down";
  return bundle.fetched.statbotics ? `EPA from Statbotics ${relTime(bundle.fetched.statbotics, now)}` : "Statbotics not updated yet";
}

/** Rank and record, then EPA, OPR and CCWM, with how fresh they are. */
export function TeamHeader({
  bundle,
  team,
  stats,
  pit,
  now,
}: {
  bundle: EventBundle;
  team: number;
  stats: TeamStats | undefined;
  /** Pit address from Nexus, when the event has a pit map. */
  pit?: string | null;
  now: number;
}) {
  const key = `frc${team}`;
  const ranking = bundle.rankings.find((r) => r.team_key === key);
  const rec = ranking?.record;
  const epa = bundle.epa[team];
  const opr = bundle.oprs?.oprs[key];
  const ccwm = bundle.oprs?.ccwms[key];
  const next = nextMatch(bundle, team);
  const station = next ? stationOf(next, team) : null;
  const nextTime = next ? matchTime(next) : null;

  return (
    <Panel>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="tabular font-display text-[20px] leading-7 font-bold">
            {ranking ? `Rank ${ranking.rank} of ${bundle.rankings.length}` : "Not ranked yet"}
            {rec && <span className="font-semibold text-ink-2"> · {`${rec.wins}-${rec.losses}-${rec.ties}`}</span>}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {pit && <PitAddress pit={pit} />}
            <Meta>
              {stats?.played ? `Scouted in ${stats.played} ${stats.played === 1 ? "match" : "matches"}` : "Not scouted yet"}
            </Meta>
          </div>
        </div>
        <Button asChild variant="secondary">
          <Link href={`/compare?t=${team}`}>Compare</Link>
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Stat label="EPA" value={epa ? formatNumber(epa.total) : "–"} hue="gold" />
        <Stat label="OPR" value={opr != null ? formatNumber(opr) : "–"} hue="cyan" />
        <Stat label="CCWM" value={ccwm != null ? formatNumber(ccwm) : "–"} hue="violet" />
      </div>
      <Meta className="mt-3">
        {epaNote(bundle, team, now)} · OPR from TBA {relTime(bundle.fetched.tba, now)}
      </Meta>

      {next && station && (
        <p className="mt-4 border-t border-line pt-3 text-[15px]">
          <span className="text-ink-2">Next </span>
          <span className="tabular font-mono font-semibold">{matchLabel(next.key)}</span>{" "}
          <StationText station={station}>{stationLabel(station)}</StationText>
          {nextTime && <span className="tabular text-ink-3"> · {nextTime}</span>}
        </p>
      )}
    </Panel>
  );
}
