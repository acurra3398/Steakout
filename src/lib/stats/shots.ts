import type { GameConfig, TapRef } from "@/game/types";
import type { Report } from "@/lib/model";
import { phaseOf } from "./context";

/** One located tap: where the robot was when the scout tapped a shot, miss or pass. */
export interface Shot extends TapRef {
  matchKey: string;
  code: string;
  /** 0-1000 from the robot's own alliance wall, and across the field. */
  x: number;
  y: number;
  /** score: made, miss: missed, neutral: anything else located (a pass). */
  tone: "score" | "miss" | "neutral";
  /** How much one tap counts for (+5 fuel is 5). */
  value: number;
  /** In an auto phase (a phase whose id says "auto"). */
  auto: boolean;
}

/**
 * Every located tap in these reports, in report order then time. Undone taps,
 * no-shows and taps without a spot are left out; `t` already has any shift
 * correction (pass effective reports).
 */
export function locatedTaps(game: GameConfig, reports: readonly Pick<Report, "id" | "matchKey" | "taps" | "noShow">[]): Shot[] {
  const actions = new Map(game.actions.map((a) => [a.code, a]));
  const out: Shot[] = [];
  for (const r of reports) {
    if (r.noShow) continue;
    const mine: Shot[] = [];
    r.taps.forEach((tap, index) => {
      const a = actions.get(tap.c);
      if (tap.u || !a?.located || tap.x === undefined || tap.y === undefined || a.tone === "problem") return;
      mine.push({
        reportId: r.id,
        tap: index,
        t: tap.t,
        matchKey: r.matchKey,
        code: tap.c,
        x: tap.x,
        y: tap.y,
        tone: a.tone === "score" ? "score" : a.tone === "miss" ? "miss" : "neutral",
        value: a.kind === "count" ? (a.value ?? 1) : 1,
        auto: /auto/i.test(phaseOf(game, tap.t)),
      });
    });
    out.push(...mine.sort((a, b) => a.t - b.t || a.tap - b.tap));
  }
  return out;
}
