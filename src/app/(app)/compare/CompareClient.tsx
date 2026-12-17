"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { Screen } from "@/components/shell/AppShell";
import { AddTeam, CompareHeader, CompareSection, type CompareLine } from "@/components/team/CompareGrid";
import { betterMarks, formatNumber, metricView, parseTeams, primaryValue, plural, typicalTimes } from "@/components/team/metric-view";
import { Loading, NoEventData } from "@/components/team/states";
import { teamRows, type TeamRow } from "@/components/team/teams-list";
import { game } from "@/game";
import { useCurrentEvent } from "@/lib/event";
import type { EventStats } from "@/lib/stats";
import type { EventBundle } from "@/lib/tba/types";
import { useEventStats } from "@/lib/use-stats";

export function CompareClient() {
  const router = useRouter();
  const teams = parseTeams(useSearchParams().get("t"));
  const { eventKey, bundle } = useCurrentEvent();
  const stats = useEventStats();

  const setTeams = (list: number[]) => router.replace(list.length ? `/compare?t=${list.join(",")}` : "/compare");

  if (eventKey === undefined || bundle === undefined || stats === undefined) {
    return (
      <Screen title="Compare" back="/teams">
        <Loading />
      </Screen>
    );
  }
  if (!eventKey || !bundle || !stats) {
    return (
      <Screen title="Compare" back="/teams">
        <NoEventData eventKey={eventKey} />
      </Screen>
    );
  }
  return (
    <Screen title="Compare" back="/teams" wide>
      <CompareBody teams={teams} bundle={bundle} stats={stats} onChange={setTeams} />
    </Screen>
  );
}

function CompareBody({
  teams,
  bundle,
  stats,
  onChange,
}: {
  teams: number[];
  bundle: EventBundle;
  stats: EventStats;
  onChange: (teams: number[]) => void;
}) {
  const all = useMemo(() => teamRows(bundle, stats.teams), [bundle, stats]);
  const rows = teams.map(
    (t): TeamRow => all.find((r) => r.team === t) ?? { team: t, name: "", rank: null, epa: null, opr: null, stats: stats.teams.get(t) },
  );
  const typical = useMemo(() => typicalTimes(stats.teams.values(), game), [stats]);
  const reports = useMemo(() => new Map(stats.reports.map((r) => [r.id, r])), [stats]);

  const event: CompareLine[] = (() => {
    const ccwm = (t: number) => bundle.oprs?.ccwms[`frc${t}`] ?? null;
    const line = (key: string, label: string, values: (number | null)[], higher: boolean, fmt = formatNumber): CompareLine => {
      const marks = betterMarks(values, higher, 1);
      return {
        key,
        label,
        cells: values.map((v, i) => ({ value: v === null ? "–" : fmt(v), proof: null, trust: null, sample: null, better: marks[i] })),
      };
    };
    return [
      line("rank", "Rank", rows.map((r) => r.rank), false, String),
      line("epa", "EPA", rows.map((r) => r.epa), true),
      line("opr", "OPR", rows.map((r) => r.opr), true),
      line("ccwm", "CCWM", rows.map((r) => ccwm(r.team)), true),
    ];
  })();

  const scouted: CompareLine[] = (() => {
    const ordered = [...game.metrics.filter((m) => m.headline), ...game.metrics.filter((m) => !m.headline)];
    return ordered.map((def) => {
      const views = rows.map((r) => {
        const s = r.stats?.metrics[def.id];
        return s ? metricView(def, s, r.stats!.trust[def.id] ?? null, { game, team: r.team, reports, typical }) : null;
      });
      const marks = betterMarks(
        views.map((v) => (v ? primaryValue(v.summary) : null)),
        def.higherIsBetter !== false,
        // Averages show one decimal; rates are exact fractions.
        def.summary === "average" ? 1 : undefined,
      );
      return {
        key: def.id,
        label: def.label,
        cells: views.map((v, i) => ({
          value: v?.value ?? "–",
          proof: v ? v.proof : [],
          trust: v && v.summary.n > 0 ? v.trust : null,
          sample: v && v.summary.n > 0 ? plural(v.summary.n, "match", "matches") : "Not scouted",
          better: marks[i],
        })),
      };
    });
  })();

  return (
    <div className="mx-auto max-w-4xl">
      {rows.length > 0 && <CompareHeader rows={rows} onRemove={(t) => onChange(teams.filter((x) => x !== t))} />}
      {rows.length < 3 && (
        <div className="mt-4">
          <AddTeam rows={all} exclude={teams} onAdd={(t) => onChange([...teams, t])}>
            <p className="mb-3 text-[14px] text-ink-2">
              {rows.length === 0 ? "Pick 2 or 3 teams to put side by side." : rows.length === 1 ? "Add 1 or 2 more teams." : "Add a third team if you like."}
            </p>
          </AddTeam>
        </div>
      )}
      {rows.length >= 2 && (
        <>
          <CompareSection title="Event" lines={event} />
          <CompareSection title="What we scouted" lines={scouted} />
        </>
      )}
    </div>
  );
}
