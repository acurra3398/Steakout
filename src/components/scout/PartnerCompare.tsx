"use client";

import Link from "next/link";
import { STATIONS } from "@/game/types";
import { scoringMetric, scoringTiers, type Tier } from "@/lib/stats/tiers";
import { stationOf, teamName } from "@/lib/schedule";
import type { EventBundle } from "@/lib/tba/types";
import { useEventStats } from "@/lib/use-stats";
import { cn } from "@/lib/utils";

const TIER_STYLE: Record<Tier, string> = {
  "a lot": "bg-good-soft text-good-ink",
  some: "bg-gold-soft text-gold-ink",
  "a little": "bg-raised text-ink-2",
};

const ordinal = ["top scorer", "middle scorer", "lowest scorer"];

/**
 * After a match: the robot you watched next to its two alliance partners. Average points from
 * our scouting (or EPA when we haven't scouted a partner), this match where anyone scouted it,
 * and the plain-words tier. Answers "is this team carrying its alliance or riding along?"
 */
export function PartnerCompare({
  matchKey,
  team,
  bundle,
  top,
  onPick,
}: {
  matchKey: string;
  team: number;
  bundle: EventBundle;
  /** The scout's answer to "which robot did the most?": a team, 0 for not sure, undefined before they answer. */
  top: number | undefined;
  onPick: (team: number) => void;
}) {
  const stats = useEventStats();
  const match = bundle.matches.find((m) => m.key === matchKey);
  const station = match ? stationOf(match, team) : null;
  if (!stats || !match || !station) return null;

  const color = station.startsWith("red") ? "red" : "blue";
  const trio = STATIONS.filter((s) => s.startsWith(color))
    .map((s) => match.alliances[color].team_keys[Number(s.slice(-1)) - 1])
    .filter(Boolean)
    .map((k) => Number(k.replace(/^frc/, "").replace(/[A-Z]$/, "")));
  if (trio.length < 2) return null;

  // Ask first, so the scout gives their own read before seeing the numbers.
  if (top === undefined) {
    return (
      <section className="rounded-[var(--radius-card)] border border-brand-line bg-card p-4 shadow-[var(--shadow-soft)]" aria-label="Which robot did the most">
        <h2 className="text-[18px] leading-6 font-bold">Which robot did the most for its alliance?</h2>
        <p className="mt-1 text-[14px] text-ink-2">Your gut call. It helps strategy tell who carries and who rides along.</p>
        <div className="mt-3 grid gap-2">
          {trio.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onPick(t)}
              className="flex min-h-14 items-center gap-3 rounded-[14px] border border-line bg-raised px-4 text-left transition-[background-color,transform] hover:bg-sunken active:scale-[0.98]"
            >
              <span className="figure text-[20px]">{t}</span>
              <span className="min-w-0 flex-1 truncate text-[15px] text-ink-2">{teamName(bundle, t)}</span>
              {t === team && <span className="shrink-0 text-[12px] font-semibold text-brand-ink">You watched</span>}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => onPick(0)} className="mt-3 min-h-11 w-full text-center text-[14px] text-ink-3 underline underline-offset-4">
          Not sure
        </button>
      </section>
    );
  }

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
    const here = metric ? s?.matches.find((x) => x.matchKey === matchKey)?.metrics[metric]?.value : null;
    return {
      team: t,
      avg,
      n: s?.played ?? 0,
      thisMatch: typeof here === "number" ? here : null,
      epa: bundle.epa[t]?.total ?? null,
      tier: tiers.get(t) ?? null,
    };
  });
  // Rank on our scouting when every robot has some, else EPA so a new partner still compares.
  const useAvg = rows.every((r) => r.avg !== null);
  const key = (r: (typeof rows)[number]) => (useAvg ? r.avg : r.epa) ?? -Infinity;
  const ranked = [...rows].sort((a, b) => key(b) - key(a));
  const place = ranked.findIndex((r) => r.team === team);
  const known = rows.some((r) => key(r) !== -Infinity);
  const fmt = (v: number | null) => (v === null ? "—" : String(Math.round(v)));

  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-soft)]" aria-label="Compared with its partners">
      <h2 className="text-[18px] leading-6 font-bold">{team} next to its partners</h2>
      {known && (
        <p className="mt-1 text-[14px] text-ink-2">
          {team} is the {ordinal[Math.min(place, 2)]} on this alliance{useAvg ? ", from our scouting" : ", by EPA"}.
        </p>
      )}
      <div className="mt-3 overflow-hidden rounded-[12px] border border-line">
        <table className="tabular w-full text-[15px]">
          <thead className="bg-raised text-left text-[12px] font-semibold whitespace-nowrap text-ink-2">
            <tr>
              <th className="px-3 py-2 font-semibold">Team</th>
              <th className="px-2 py-2 text-right font-semibold">This match</th>
              <th className="px-2 py-2 text-right font-semibold">Avg pts</th>
              <th className="px-3 py-2 text-right font-semibold">EPA</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((r) => (
              <tr key={r.team} className={cn("border-t border-line", r.team === team && "bg-brand-soft")}>
                <td className="px-3 py-2.5">
                  <Link href={`/team?n=${r.team}`} className="font-bold underline-offset-4 hover:underline">
                    {r.team}
                  </Link>
                  {(votes.get(r.team) ?? 0) > 0 && (
                    <span className="ml-1.5 text-[12px] font-semibold whitespace-nowrap text-gold-ink" title="Times scouts named it the top robot">
                      ★ {votes.get(r.team)}
                    </span>
                  )}
                  {r.tier && (
                    <span className={cn("ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", TIER_STYLE[r.tier])}>
                      Scores {r.tier}
                    </span>
                  )}
                </td>
                <td className="px-2 py-2.5 text-right">{fmt(r.thisMatch)}</td>
                <td className="px-2 py-2.5 text-right">
                  {fmt(r.avg)}
                  {r.avg !== null && <span className="ml-1 text-[12px] text-ink-3">({r.n})</span>}
                </td>
                <td className="px-3 py-2.5 text-right text-ink-2">{r.epa === null ? "—" : r.epa.toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-ink-3">
        Points are estimated from shooting time and the official score. Brackets: matches scouted. ★: times scouts named it the top robot.
      </p>
    </section>
  );
}
