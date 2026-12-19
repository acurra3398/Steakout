import type { GameConfig } from "@/game/types";
import { compareMatchKeys, matchLabel } from "@/lib/format";
import type { Note } from "@/lib/model";
import type { EffectiveReport, TbaChecks, TeamStats } from "@/lib/stats";

/**
 * Reports worth a head scout's look, with plain reasons. Pure.
 *
 * Worst first: a team TBA doesn't have in the match, then a per-robot TBA
 * mismatch or an open mistake note, then two scouts disagreeing, then an
 * alliance total that's off (that one lands on all three robots, so it's the
 * weakest hint about any one report).
 */

export type ReasonKind = "replay" | "wrong-team" | "tba" | "mistake" | "disagree" | "alliance";

export interface Reason {
  kind: ReasonKind;
  text: string;
}

export const SEVERITY: Record<ReasonKind, number> = { replay: 2, "wrong-team": 4, tba: 3, mistake: 3, disagree: 2, alliance: 1 };

export interface ReviewItem {
  report: EffectiveReport;
  reasons: Reason[];
  severity: number;
  /** A head scout already changed this report. */
  corrected: boolean;
}

/** yes/no for booleans, one decimal at most for numbers. */
export function fmtValue(v: number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "nothing";
  if (typeof v === "boolean") return v ? "yes" : "no";
  return String(Math.round(v * 10) / 10);
}

const alliance = (c: "red" | "blue") => (c === "red" ? "Red" : "Blue");

export interface ReviewInput {
  game: GameConfig;
  /** Every effective report, discarded ones included. */
  reports: EffectiveReport[];
  teams: Map<number, TeamStats>;
  tba: TbaChecks;
  notes: Note[];
}

/** reportId → why it's worth a look. */
export function reviewReasons({ game, teams, tba, notes }: Omit<ReviewInput, "reports">): Map<string, Reason[]> {
  const out = new Map<string, Reason[]>();
  const add = (id: string, r: Reason) => {
    const list = out.get(id) ?? [];
    if (!list.some((x) => x.kind === r.kind && x.text === r.text)) list.push(r);
    out.set(id, list);
  };

  for (const x of tba.notInMatch) {
    for (const id of x.reportIds) add(id, { kind: "wrong-team", text: `TBA doesn't have ${x.team} in ${matchLabel(x.matchKey)}` });
  }

  for (const check of tba.robot) {
    for (const rc of check.reports) {
      if (rc.agree) continue;
      add(rc.reportId, { kind: "tba", text: `${check.label}: TBA says ${fmtValue(check.official)}, scout saw ${fmtValue(rc.scouted)}` });
    }
  }

  const label = new Map(game.metrics.map((m) => [m.id, m.label]));
  for (const s of teams.values()) {
    for (const m of s.matches) {
      for (const { report } of m.reports) {
        const missed = report.fields.missed;
        if (Array.isArray(missed) && missed.length) add(report.id,{kind:"replay",text:"Missed view · "+missed.join(", ")});
        else if (report.fields.replayOwner) add(report.id,{kind:"replay",text:"Replay assigned"});
      }
      if (m.reports.length < 2) continue;
      const off = Object.entries(m.metrics)
        .filter(([, mm]) => mm.agree === false)
        .map(([id]) => label.get(id) ?? id);
      if (!off.length) continue;
      const text = `Scouts disagree on ${off.slice(0, 3).join(", ")}${off.length > 3 ? ` and ${off.length - 3} more` : ""}`;
      for (const r of m.reports) add(r.reportId, { kind: "disagree", text });
    }
  }

  for (const [id, checks] of tba.allianceOff) {
    for (const c of checks) {
      add(id, { kind: "alliance", text: `${alliance(c.color)} ${c.label.toLowerCase()}: scouts ${fmtValue(c.scouted)}, TBA ${fmtValue(c.official)}` });
    }
  }

  for (const n of notes) {
    if (n.kind !== "mistake" || !n.reportId || n.resolvedAt || n.deletedAt) continue;
    add(n.reportId, { kind: "mistake", text: `${n.authorName}: ${n.body}` });
  }

  for (const list of out.values()) list.sort((a, b) => SEVERITY[b.kind] - SEVERITY[a.kind]);
  return out;
}

/** Sign off only the exact set of findings reviewed on this version. */
export function reviewKey(report: EffectiveReport, reasons: Reason[]) {
  return JSON.stringify([report.id, report.updatedAt, report.corrections.map(c => c.id), reasons]);
}
export function reviewed(item: ReviewItem, seen: Set<string>) {
  return !item.report.fields.replayOwner && !item.reasons.some(reason => reason.kind === "mistake") && seen.has(reviewKey(item.report, item.reasons));
}

/** Reports with at least one reason. Not yet corrected first, then worst, then most recent match. */
export function reviewItems(input: ReviewInput): ReviewItem[] {
  const reasons = reviewReasons(input);
  const items: ReviewItem[] = [];
  for (const report of input.reports) {
    const list = reasons.get(report.id);
    if (!list?.length) continue;
    items.push({
      report,
      reasons: list,
      severity: Math.max(...list.map((r) => SEVERITY[r.kind])),
      corrected: report.corrections.length > 0,
    });
  }
  return items.sort(
    (a, b) =>
      Number(a.corrected) - Number(b.corrected) ||
      b.severity - a.severity ||
      compareMatchKeys(b.report.matchKey, a.report.matchKey) ||
      a.report.team - b.report.team ||
      (a.report.id < b.report.id ? -1 : 1),
  );
}
