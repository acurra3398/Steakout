"use client";

import { scoringMetric, scoringTiers, type Tier } from "@/lib/stats/tiers";
import { stationOf, teamNumber } from "@/lib/schedule";
import type { EventBundle } from "@/lib/tba/types";
import { useEventStats } from "@/lib/use-stats";
import { cn } from "@/lib/utils";

const TIER_STYLE: Record<Tier, string> = {
  "a lot": "bg-good-soft text-good-ink",
  some: "bg-gold-soft text-gold-ink",
  "a little": "bg-raised text-ink-2",
};

const ordinal = ["top scorer", "middle scorer", "lowest scorer"];

export function allianceTeams(bundle: EventBundle, matchKey: string, team: number) {
  const match = bundle.matches.find((m) => m.key === matchKey);
  const station = match && stationOf(match, team);
  if (!match || !station) return [];
  const keys = match.alliances[station.startsWith("red") ? "red" : "blue"].team_keys;
  return keys.slice(0, 3).map(teamNumber).filter(Number.isFinite);
}

/** The choice belongs to the draft. Show prior stats only after the scout answers. */
export function PartnerCompare({
  team,
  bundle,
  trio,
  top,
  onPick,
}: {
  team: number;
  bundle: EventBundle;
  trio: number[];
  top?: number;
  onPick: (team: number) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="font-bold">Which robot did the most for its alliance?</legend>
      <p className="mb-2 text-sm text-ink-2">Choose one. If you missed a partner, use Not sure.</p>
      <div className="grid grid-cols-4 gap-1.5">
        {[...trio, 0].map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={top === t}
            onClick={() => onPick(t)}
            className="flex min-h-12 flex-col items-center justify-center rounded-xl border border-line-strong bg-card text-[15px] font-bold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {t || "Not sure"}
            {t === team && <span className="text-[11px] font-normal">Your robot</span>}
          </button>
        ))}
      </div>
      {top !== undefined && <Comparison trio={trio} team={team} bundle={bundle} />}
    </fieldset>
  );
}

function Comparison({ trio, team, bundle }: { trio: number[]; team: number; bundle: EventBundle }) {
  const stats = useEventStats();
  if (!stats) return null;
  // How often scouts named each team the top robot on its alliance, across the event.
  const votes = new Map<number, number>();
  for (const r of stats.reports) {
    const v = r.fields.topRobot;
    if (!r.discarded && typeof v === "number" && v > 0) votes.set(v, (votes.get(v) ?? 0) + 1);
  }

  const metric = scoringMetric(stats.teams);
  const tiers = scoringTiers(stats.teams, metric);
  const rows = trio.map((t) => {
    const s = stats.teams.get(t);
    const m = metric ? s?.metrics[metric] : undefined;
    const avg = m?.summary === "average" ? m.mean : null;
    return {
      team: t,
      avg,
      n: m?.n ?? 0,
      epa: bundle.epa[t]?.total ?? null,
      tier: (m?.n ?? 0) >= 3 ? (tiers.get(t) ?? null) : null,
    };
  });
  // Rank on our scouting when every robot has some, else EPA so a new partner still compares.
  const useAvg = rows.every((r) => r.avg !== null);
  const key = (r: (typeof rows)[number]) => (useAvg ? r.avg : r.epa) ?? -Infinity;
  const ranked = [...rows].sort((a, b) => key(b) - key(a));
  const place = ranked.findIndex((r) => r.team === team);
  const known =
    (!useAvg || rows.every((r) => r.n >= 3)) &&
    rows.length === 3 &&
    rows.every((r) => Number.isFinite(key(r))) &&
    new Set(rows.map((r) => Math.round(key(r)))).size === 3;
  const fmt = (v: number | null) => (v === null ? "—" : String(Math.round(v)));

  return (
    <section aria-label="Compared with its partners" className="mt-2 rounded-xl border border-line bg-card px-3 py-2 text-sm">
      <h3 className="font-semibold">Alliance before this report</h3>
      {known && (
        <p className="text-xs text-ink-2">
          {team} ranks as {ordinal[place]} by {useAvg ? "average points" : "EPA"}.
        </p>
      )}
      <ul className="tabular mt-1 divide-y divide-line">
        {ranked.map((r) => (
          <li key={r.team} className="flex flex-wrap items-center gap-x-3 py-1">
            <strong className={cn(team === r.team && "text-area-ink")}>{r.team}</strong>
            {r.tier && <span className={cn("rounded px-1 text-xs", TIER_STYLE[r.tier])}>Scores {r.tier}</span>}
            {votes.has(r.team) && (
              <span className="text-xs" title="Alliance votes">
                ★ {votes.get(r.team)}
              </span>
            )}
            <span className="ml-auto">
              Avg {fmt(r.avg)} ({r.n}) · EPA {fmt(r.epa)}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-2">Avg includes estimates · (matches) · ★ votes</p>
    </section>
  );
}
