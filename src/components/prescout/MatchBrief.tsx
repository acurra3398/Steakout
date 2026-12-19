"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/pit/parts";
import { OUR_TEAM } from "@/components/pit/pit";
import { Button } from "@/components/ui/button";
import { game } from "@/game";
import { db } from "@/lib/db";
import { pct } from "@/lib/format";
import type { Member, Note, PitReport } from "@/lib/model";
import { teamName, teamNumber } from "@/lib/schedule";
import { latestPit, type ClaimCheck, type MetricSummary, type TeamStats } from "@/lib/stats";
import type { EventBundle, TbaMatch } from "@/lib/tba/types";
import { useEventStats } from "@/lib/use-stats";
import { cn } from "@/lib/utils";
import { giveMatch, useMembers, useNotes, usePrescout } from "./data";
import { matchTime, resultFor, sides, type Color } from "./matches";
import { NotesPanel } from "./NotesPanel";
import { AllianceTag } from "./PrescoutHome";
import { ScoutPicker } from "./ScoutPicker";

const headline = game.metrics.filter((m) => m.headline);
const pitText = game.pit.filter((f) => f.input.kind === "text");

/** /prescout?m=<match key>: a brief on one of our matches. Partners, opponents, key stats and notes. */
export function MatchBrief({
  eventKey,
  bundle,
  match,
  member,
  isLead,
}: {
  eventKey: string;
  bundle: EventBundle;
  match: TbaMatch;
  member: Member;
  isLead: boolean;
}) {
  const stats = useEventStats();
  const index = usePrescout(eventKey);
  const members = useMembers();
  const prescoutNotes = useNotes(eventKey, "prescout");
  const pit = useLiveQuery(async () => latestPit(await db.pit.where("eventKey").equals(eventKey).toArray()), [eventKey]);
  const [giving, setGiving] = useState(false);

  const ours = sides(match, OUR_TEAM);
  const result = resultFor(match, OUR_TEAM);
  const groups: { title: string; color: Color; teams: number[] }[] = ours
    ? [
        { title: "Our alliance", color: ours.color, teams: [OUR_TEAM, ...ours.partners] },
        { title: "Against us", color: ours.color === "red" ? "blue" : "red", teams: ours.opponents },
      ]
    : (["red", "blue"] as const).map((c) => ({
        title: c === "red" ? "Red alliance" : "Blue alliance",
        color: c,
        teams: match.alliances[c].team_keys.map(teamNumber),
      }));

  const owner = index?.byMatch.get(match.key) ?? null;
  const ownerText = owner
    ? owner.scoutId === member.id
      ? "Your brief"
      : `${members?.find((m) => m.id === owner.scoutId)?.name ?? "Someone"} is writing this brief`
    : "Nobody is on this brief";
  const when = matchTime(match, bundle.event.timezone);

  return (
    <div className="space-y-4">
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
        {ours && <AllianceTag color={ours.color} />}
        <p className="tabular min-w-0 flex-1 text-[14px] text-ink-2">
          {[
            when,
            result?.result
              ? `${result.result === "W" ? "Won" : result.result === "L" ? "Lost" : "Tied"} ${result.ours}–${result.theirs}`
              : null,
            index ? ownerText : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {isLead && index && members && (
          <Button variant="secondary" onClick={() => setGiving(true)}>
            {owner ? "Give to someone else" : "Give to"}
          </Button>
        )}
      </div>

      <NotesPanel
        eventKey={eventKey}
        kind="brief"
        matchKey={match.key}
        member={member}
        isLead={isLead}
        title="Drive team plan"
        placeholder="Auto lanes, roles, biggest risk and fallback. After the match, what changed?"
        empty="Agree on auto lanes, roles and a backup plan. A Super Scout can watch traffic, defense and partner coordination for the alliance."
      />

      {groups.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="text-[18px] leading-6 font-bold">{g.title}</h2>
          {g.teams.map((t) => (
            <BriefTeam
              key={t}
              team={t}
              name={teamName(bundle, t)}
              color={g.color}
              epa={bundle.epa[t]?.total ?? null}
              stats={stats ? stats.teams.get(t) : undefined}
              loading={stats === undefined}
              claims={stats?.claims.get(t) ?? []}
              pit={pit?.get(t) ?? null}
              note={latestNote(prescoutNotes, t)}
            />
          ))}
        </section>
      ))}

      {isLead && index && members && (
        <ScoutPicker
          open={giving}
          onOpenChange={setGiving}
          title="Give this brief to"
          members={members}
          current={owner?.scoutId ?? null}
          onPick={(id) => void giveMatch(eventKey, index.rows, match.key, id)}
        />
      )}
    </div>
  );
}

function latestNote(notes: Note[] | undefined, team: number): Note | null {
  let best: Note | null = null;
  for (const n of notes ?? []) if (n.team === team && (!best || n.createdAt > best.createdAt)) best = n;
  return best;
}

/** A summary in plain numbers: averages to one decimal, rates as "60%" with "3 of 5". */
function formatSummary(s: MetricSummary): { value: string; detail: string | null } {
  if (s.summary === "rate") return { value: pct(s.rate), detail: s.n ? `${s.yes} of ${s.n}` : null };
  if (s.summary === "best") return { value: s.best == null ? "–" : String(s.best), detail: null };
  const estimated = s.matches.some((m) => m.estimated);
  return { value: s.mean == null ? "–" : estimated ? "≈" + Math.round(s.mean) : s.mean.toFixed(1), detail: s.n ? "n=" + s.n : null };
}

/** One team in a brief: EPA, the headline stats, claims against reality, pit notes, the newest pre-scout note. */
function BriefTeam({
  team,
  name,
  color,
  epa,
  stats,
  loading,
  claims,
  pit,
  note,
}: {
  team: number;
  name: string;
  color: Color;
  epa: number | null;
  stats: TeamStats | undefined;
  loading: boolean;
  claims: ClaimCheck[];
  pit: PitReport | null;
  note: Note | null;
}) {
  const points = stats?.metrics.points;
  const latest = stats?.matches
    .slice()
    .reverse()
    .flatMap((m) => m.reports)
    .map((r) => r.report.fields.notes)
    .find((n): n is string => typeof n === "string" && !!n.trim());
  const sources = [...new Set(points?.matches.flatMap((m) => m.sources ?? []) ?? [])];
  const texts = pit ? pitText.filter((f) => typeof pit.fields[f.id] === "string" && (pit.fields[f.id] as string).trim()) : [];
  return (
    <Card>
      <div className="flex items-baseline gap-2">
        <Link
          href={`/prescout?n=${team}`}
          className={cn("figure text-[20px] underline-offset-4 hover:underline", color === "red" ? "text-red-ink" : "text-blue-ink")}
        >
          {team}
        </Link>
        <span className="min-w-0 flex-1 truncate text-[15px] text-ink-2">{name}</span>
        <span className="tabular shrink-0 font-mono text-[13px] text-ink-3">{epa != null ? `EPA ${epa.toFixed(1)}` : "No EPA"}</span>
      </div>

      {stats && stats.played > 0 ? (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-3">
            {headline.map((m) => {
              const s = stats.metrics[m.id];
              const f = s ? formatSummary(s) : { value: "–", detail: null };
              return (
                <div key={m.id} className="min-w-0">
                  <dt className="text-[12px] text-ink-3">{m.label}</dt>
                  <dd className="tabular font-mono text-[17px] leading-6">
                    {f.value}
                    {f.detail && <span className="ml-1 font-sans text-[12px] text-ink-3">{f.detail}</span>}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="tabular mt-2 text-[13px] text-ink-3">
            {points?.summary === "average" && points.n > 4 && points.recent != null && (
              <span className="block text-ink">
                Last 4 · {Math.round(points.recent)} pts vs {Math.round(points.mean!)} event avg
              </span>
            )}
            {sources.length > 0 && (
              <span className="block">
                ≈ estimates · {sources.join(", ")}
                {sources.includes("fallback") && " (uncalibrated)"}
              </span>
            )}
            Scouted in {stats.played} {stats.played === 1 ? "match" : "matches"}
          </p>
        </>
      ) : (
        <p className="mt-2 text-[14px] text-ink-3">{loading || stats?.noShows.length ? "" : "Not scouted here yet."}</p>
      )}

      {!!stats?.noShows.length && <p className="mt-1 text-sm">No-shows · {stats.noShows.length}</p>}
      {latest && <p className="mt-2 text-sm wrap-anywhere">Latest observation · {latest}</p>}
      {(claims.length > 0 || texts.length > 0 || note) && (
        <details className="mt-3 space-y-1.5 border-t border-line pt-3 text-[14px]">
          <summary className="cursor-pointer font-semibold">Pit claims and notes</summary>
          {claims.map((c) => (
            <p key={c.claimId} className="text-ink-2">
              {c.sentence}
            </p>
          ))}
          {texts.map((f) => (
            <p key={f.id}>
              <span className="text-ink-3">{f.label}: </span>
              {String(pit!.fields[f.id])}
            </p>
          ))}
          {note && (
            <p>
              <span className="text-ink-3">{note.authorName}: </span>
              {note.body}
            </p>
          )}
        </details>
      )}
      <Link className="mr-4 inline-flex min-h-11 items-center text-sm font-semibold" href={"/tools?view=paths&team=" + team}>
        Auto paths
      </Link>
      <Link
        href={`/team?n=${team}`}
        className="mt-3 inline-flex h-11 items-center text-[14px] text-ink-2 underline-offset-4 hover:underline"
      >
        Stats and clips
      </Link>
    </Card>
  );
}
