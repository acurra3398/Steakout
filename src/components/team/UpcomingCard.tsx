"use client";

import Link from "next/link";
import { matchLabel } from "@/lib/format";
import { stationLabel } from "@/lib/schedule";
import type { UpcomingMatch } from "./metric-view";
import { Meta, Panel, PanelTitle, StationText } from "./ui";

/** "Sat 2:30 PM" from TBA's predicted (or scheduled) time. */
export function matchTime(m: UpcomingMatch["match"]): string | null {
  const sec = m.predicted_time ?? m.time;
  if (!sec) return null;
  return new Date(sec * 1000).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}

function TeamLinks({ teams }: { teams: number[] }) {
  return (
    <>
      {teams.map((t, i) => (
        <span key={t}>
          {i > 0 && ", "}
          <Link href={`/team?n=${t}`} className="tabular font-mono underline-offset-4 hover:underline">
            {t}
          </Link>
        </span>
      ))}
    </>
  );
}

export function UpcomingCard({ matches }: { matches: UpcomingMatch[] }) {
  return (
    <Panel>
      <PanelTitle>Coming up</PanelTitle>
      {matches.length === 0 ? (
        <Meta className="mt-1">No more matches on the schedule</Meta>
      ) : (
        <ul className="mt-2">
          {matches.map((u) => {
            const time = matchTime(u.match);
            return (
              <li key={u.match.key} className="border-t border-line py-3 first:border-t-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[15px]">
                    <span className="tabular font-mono">{matchLabel(u.match.key)}</span>{" "}
                    <StationText station={u.station}>{stationLabel(u.station)}</StationText>
                  </p>
                  {time && <span className="tabular text-[13px] text-ink-3">{time}</span>}
                </div>
                <p className="mt-1 text-[14px] text-ink-2">
                  With <TeamLinks teams={u.partners} /> · Against <TeamLinks teams={u.opponents} />
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
