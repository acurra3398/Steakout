import type { GameConfig } from "@/game/types";
import type { Correction, PitReport, Report } from "@/lib/model";
import type { EventBundle } from "@/lib/tba/types";
import { claimsVsReality, type ClaimCheck } from "./claims";
import { estimateRates, type EstimateSummary } from "./estimates";
import { applyCorrections, type EffectiveReport } from "./corrections";
import { emptyTbaChecks, tbaChecks, type ScoutAccuracy, type TbaChecks } from "./tba-checks";
import { teamStats, type TeamStats } from "./team";
import { metricTrust } from "./trust";

export interface EventStatsInput {
  game: GameConfig;
  /** One event's reports, straight from Dexie. Deleted and unsubmitted ones are skipped. */
  reports: Report[];
  corrections: Correction[];
  pit: PitReport[];
  bundle?: EventBundle | null;
}

export interface EventStats {
  teams: Map<number, TeamStats>;
  /** Per team with a pit report. */
  claims: Map<number, ClaimCheck[]>;
  tba: TbaChecks;
  scoutAccuracy: ScoutAccuracy[];
  /** Every effective report, discarded ones included (for review screens). */
  reports: EffectiveReport[];
  /** How volleys were turned into fuel this event. */
  estimates: EstimateSummary[];
}

/** Runs the whole engine. Pure: call it again whenever the Dexie data changes. */
export function eventStats({ game, reports, corrections, pit, bundle }: EventStatsInput): EventStats {
  const effective = applyCorrections(reports, corrections);
  const { rates, summaries } = estimateRates(game, effective, bundle?.matches);
  const teams = teamStats(game, effective, { matches: bundle?.matches, rates });
  const tba = bundle ? tbaChecks(game, teams, bundle.matches) : emptyTbaChecks();
  if (bundle) for (const [team, s] of teams) s.trust = metricTrust(s, game, tba.byTeam.get(team));
  return {
    teams,
    claims: claimsVsReality(game, pit, teams),
    tba,
    scoutAccuracy: tba.scoutAccuracy,
    reports: effective,
    estimates: summaries,
  };
}

export * from "./claims";
export * from "./context";
export * from "./corrections";
export * from "./estimates";
export * from "./tba-checks";
export * from "./team";
export * from "./trust";
export * from "./tiers";
export * from "./shots";
