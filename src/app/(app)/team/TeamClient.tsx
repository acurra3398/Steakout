"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useSearchParams } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import { Screen } from "@/components/shell/AppShell";
import { ClaimsCard } from "@/components/team/ClaimsCard";
import { ConsistencyCard } from "@/components/team/ConsistencyCard";
import { MatchesCard } from "@/components/team/MatchesCard";
import { MetricCard, MetricRow } from "@/components/team/MetricCard";
import {
  claimView,
  consistencyView,
  metricViews,
  parseTeam,
  typicalTimes,
  upcomingMatches,
  type ViewContext,
} from "@/components/team/metric-view";
import { NotesCard } from "@/components/team/NotesCard";
import { PitCard } from "@/components/team/PitCard";
import { EmptyState, Loading, NoEventData, TeamTitle } from "@/components/team/states";
import { ShotMapCard, teamShots } from "@/components/team/ShotMapCard";
import { TeamHeader } from "@/components/team/TeamHeader";
import { Panel, PanelTitle } from "@/components/team/ui";
import { UpcomingCard } from "@/components/team/UpcomingCard";
import { game } from "@/game";
import { db } from "@/lib/db";
import { useCurrentEvent } from "@/lib/event";
import { usePits } from "@/lib/nexus/use-pits";
import { useNow } from "@/lib/hooks";
import type { Member, Note, Photo } from "@/lib/model";
import { teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import { latestPit, type EventStats } from "@/lib/stats";
import type { EventBundle } from "@/lib/tba/types";
import { useEventStats } from "@/lib/use-stats";
import { cn } from "@/lib/utils";

const NOTE_KINDS = new Set<Note["kind"]>(["team", "prescout", "pick"]);

export function TeamClient() {
  const team = parseTeam(useSearchParams().get("n"));
  const { member, isLead } = useMember();
  const { eventKey, bundle } = useCurrentEvent();
  const stats = useEventStats();
  const pits = usePits(eventKey);
  const now = useNow();

  // This team's pit reports, notes and photos, straight from the phone.
  const extras = useLiveQuery(async () => {
    if (!eventKey || !team) return null;
    const [pit, notes, photos] = await Promise.all([
      db.pit.where("[eventKey+team]").equals([eventKey, team]).toArray(),
      db.notes
        .where("team")
        .equals(team)
        .filter((n) => n.eventKey === eventKey && !n.deletedAt && NOTE_KINDS.has(n.kind))
        .toArray(),
      db.photos
        .where("[eventKey+team]")
        .equals([eventKey, team])
        .filter((p) => !p.deletedAt)
        .toArray(),
    ]);
    return {
      pit,
      notes: (notes as Note[]).sort((a, b) => b.createdAt - a.createdAt),
      photos: (photos as Photo[]).sort((a, b) => a.createdAt - b.createdAt),
    };
  }, [eventKey, team]);

  if (!team) {
    return (
      <Screen title="Team" back="/teams">
        <EmptyState title="Which team?" action={{ href: "/teams", label: "Pick from the list" }} />
      </Screen>
    );
  }

  const title = <TeamTitle team={team} nickname={bundle ? teamName(bundle, team) : undefined} />;
  if (eventKey === undefined || bundle === undefined || stats === undefined || extras === undefined) {
    return (
      <Screen title={title} back="/teams">
        <Loading />
      </Screen>
    );
  }
  if (!eventKey || !bundle || !stats || !extras) {
    return (
      <Screen title={title} back="/teams">
        <NoEventData eventKey={eventKey} />
      </Screen>
    );
  }

  const atEvent = bundle.teams.some((t) => t.team_number === team) || stats.teams.has(team);
  if (!atEvent) {
    return (
      <Screen title={title} back="/teams">
        <EmptyState title={`${team} isn't at this event`} action={{ href: "/teams", label: "See the teams here" }} />
      </Screen>
    );
  }

  return (
    <Screen title={title} back="/teams" wide>
      <TeamBody
        team={team}
        eventKey={eventKey}
        bundle={bundle}
        stats={stats}
        extras={extras}
        member={member}
        isLead={isLead}
        pit={pits.get(team) ?? null}
        now={now}
      />
    </Screen>
  );
}

/** On phones every section stacks in `order`; on wide screens they split into two columns. */
function Slot({ order, children }: { order: string; children: ReactNode }) {
  return <div className={cn(order, "min-w-0 lg:order-none")}>{children}</div>;
}

function TeamBody({
  team,
  eventKey,
  bundle,
  stats,
  extras,
  member,
  isLead,
  pit: pitAddress,
  now,
}: {
  team: number;
  eventKey: string;
  bundle: EventBundle;
  stats: EventStats;
  extras: { pit: Parameters<typeof latestPit>[0]; notes: Note[]; photos: Photo[] };
  member: Member;
  isLead: boolean;
  pit: string | null;
  now: number;
}) {
  const ts = stats.teams.get(team);
  const ctx = useMemo<ViewContext>(
    () => ({
      game,
      team,
      reports: new Map(stats.reports.map((r) => [r.id, r])),
      typical: typicalTimes(stats.teams.values(), game),
    }),
    [stats, team],
  );
  const views = useMemo(() => (ts ? metricViews(ts, ctx) : []), [ts, ctx]);
  const claims = useMemo(() => (stats.claims.get(team) ?? []).map((c) => claimView(c, ts, ctx)), [stats, team, ts, ctx]);
  const consistency = useMemo(() => (ts ? consistencyView(ts, ctx) : null), [ts, ctx]);
  const upcoming = useMemo(() => upcomingMatches(bundle, team), [bundle, team]);
  const shots = useMemo(() => teamShots(game, ts), [ts]);
  const pit = latestPit(extras.pit).get(team) ?? null;
  const claimFields = new Set(
    game.claims.filter((c) => claims.some((x) => x.check.claimId === c.id)).map((c) => c.pitField),
  );
  const headline = views.filter((v) => v.def.headline);
  const rest = views.filter((v) => !v.def.headline);

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)] lg:items-start lg:gap-6">
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <Slot order="order-1">
          <TeamHeader bundle={bundle} team={team} stats={ts} pit={pitAddress} now={now} />
        </Slot>
        <Slot order="order-2">
          {ts && ts.played > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
              {headline.map((v) => (
                <MetricCard key={v.def.id} view={v} />
              ))}
            </div>
          ) : (
            <EmptyState title="Not scouted yet">
              Stats show up here, each with its clips, once a scout covers one of their matches.
            </EmptyState>
          )}
        </Slot>
        {shots.length > 0 && (
          <Slot order="order-3">
            <ShotMapCard game={game} shots={shots} />
          </Slot>
        )}
        <Slot order="order-3">
          <ClaimsCard claims={claims} pit={pit} now={now} />
        </Slot>
        {ts && ts.played > 0 && rest.length > 0 && (
          <Slot order="order-6">
            <Panel>
              <PanelTitle>More stats</PanelTitle>
              <ul className="mt-1">
                {rest.map((v) => (
                  <MetricRow key={v.def.id} view={v} />
                ))}
              </ul>
            </Panel>
          </Slot>
        )}
        <Slot order="order-7">
          <MatchesCard game={game} stats={ts} />
        </Slot>
      </div>
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        {consistency && (
          <Slot order="order-4">
            <ConsistencyCard view={consistency} />
          </Slot>
        )}
        <Slot order="order-5">
          <NotesCard eventKey={eventKey} team={team} notes={extras.notes} member={member} isLead={isLead} now={now} />
        </Slot>
        <Slot order="order-8">
          <UpcomingCard matches={upcoming} />
        </Slot>
        <Slot order="order-9">
          <PitCard game={game} team={team} pit={pit} photos={extras.photos} claimFields={claimFields} now={now} />
        </Slot>
      </div>
    </div>
  );
}
