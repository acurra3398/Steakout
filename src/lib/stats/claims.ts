import type { GameConfig, TapRef } from "@/game/types";
import type { PitReport } from "@/lib/model";
import type { TeamStats } from "./team";

export interface ClaimMatch {
  matchKey: string;
  held: boolean;
  evidence: TapRef[];
  /** Where to start playback (tenths): the first evidence tap, or 0 (start of the match) with none. */
  at: number;
}

export interface ClaimCheck {
  claimId: string;
  /** "3-fuel auto" */
  text: string;
  metric: string;
  /** The pit answer the claim came from. */
  answer: unknown;
  pitReportId: string;
  /** Matches where it held. */
  held: number;
  /** Scouted matches it was checked against (no-shows are left out). */
  total: number;
  matches: ClaimMatch[];
  /** "They said 3-fuel auto. We saw it work 2 of 7 times" */
  sentence: string;
}

/** The newest pit report per team by updatedAt, ignoring deleted ones. */
export function latestPit(pitReports: PitReport[]): Map<number, PitReport> {
  const out = new Map<number, PitReport>();
  for (const p of pitReports) {
    if (p.deletedAt != null) continue;
    const prev = out.get(p.team);
    if (!prev || p.updatedAt > prev.updatedAt || (p.updatedAt === prev.updatedAt && p.id > prev.id)) out.set(p.team, p);
  }
  return out;
}

export function claimSentence(text: string, held: number, total: number): string {
  if (total === 0) return `They said ${text}. Not scouted yet`;
  return `They said ${text}. We saw it work ${held} of ${total} ${total === 1 ? "time" : "times"}`;
}

/**
 * What each team said in the pits against what scouts saw. Every team with a
 * pit report gets an entry (an empty list when they made no claims). A claim
 * is checked against each scouted match's combined result for its metric.
 */
export function claimsVsReality(game: GameConfig, pitReports: PitReport[], teams: Map<number, TeamStats>): Map<number, ClaimCheck[]> {
  const out = new Map<number, ClaimCheck[]>();
  for (const [team, pit] of latestPit(pitReports)) {
    const stats = teams.get(team);
    const checks: ClaimCheck[] = [];
    for (const claim of game.claims) {
      const answer = pit.fields[claim.pitField];
      let text: string | null;
      try {
        text = claim.describe(answer);
      } catch {
        text = null;
      }
      if (!text) continue;

      const matches: ClaimMatch[] = [];
      for (const m of stats?.matches ?? []) {
        const mm = m.metrics[claim.metric];
        if (!mm || mm.value === null || mm.sources?.includes("fallback")) continue;
        let held = false;
        try {
          held = claim.held(answer, { value: mm.value, evidence: mm.evidence }) === true;
        } catch {
          held = false;
        }
        matches.push({ matchKey: m.matchKey, held, evidence: mm.evidence, at: mm.evidence[0]?.t ?? 0 });
      }
      const heldCount = matches.filter((m) => m.held).length;
      checks.push({
        claimId: claim.id,
        text,
        metric: claim.metric,
        answer,
        pitReportId: pit.id,
        held: heldCount,
        total: matches.length,
        matches,
        sentence: stats?.metrics[claim.metric]?.matches.some(m => m.estimated)
          ? "Claimed " + text + ". Estimates or counts support it in " + heldCount + " of " + matches.length + " usable matches."
          : claimSentence(text, heldCount, matches.length),
      });
    }
    out.set(team, checks);
  }
  return out;
}
