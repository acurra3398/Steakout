/** Synthetic data for the stats tests. Not used by the app. */
import { expect } from "vitest";
import type { TapRef } from "@/game/types";
import type { Correction, PitReport, Report, Tap } from "@/lib/model";
import type { TbaMatch } from "@/lib/tba/types";
import type { EffectiveReport } from "./corrections";
import type { TeamStats } from "./team";

export const EVENT = "2026mdbob";
export const mk = (suffix: string) => `${EVENT}_${suffix}`;

/** Seconds → tenths. */
export const s = (sec: number) => Math.round(sec * 10);

type TapSpec = [t: number, code: string] | [t: number, code: string, "undo"] | Tap;

const toTap = (spec: TapSpec): Tap => {
  if (!Array.isArray(spec)) return spec;
  const tap: Tap = { t: spec[0], c: spec[1] };
  if (spec[2] === "undo") tap.u = 1;
  return tap;
};

let seq = 0;

export interface ReportSpec extends Partial<Omit<Report, "taps">> {
  team: number;
  match: string;
  taps?: TapSpec[];
  scout?: string;
}

export function report(spec: ReportSpec): Report {
  seq++;
  const { team, match, taps = [], scout = "ana", ...rest } = spec;
  return {
    id: `r${seq}`,
    updatedAt: 1000 + seq,
    deletedAt: null,
    eventKey: EVENT,
    matchKey: match.includes("_") ? match : mk(match),
    team,
    station: "red1",
    scoutId: scout,
    scoutName: scout[0].toUpperCase() + scout.slice(1),
    deviceId: "dev",
    game: "rebuilt2026",
    startedAt: 0,
    taps: taps.map(toTap),
    fields: {},
    noShow: false,
    createdAt: 1000 + seq,
    submittedAt: 2000 + seq,
    ...rest,
  };
}

export function correction(spec: Partial<Correction> & Pick<Correction, "targetId" | "kind">): Correction {
  seq++;
  return {
    id: `c${seq}`,
    updatedAt: 5000 + seq,
    deletedAt: null,
    eventKey: EVENT,
    value: null,
    note: null,
    byId: "lead",
    byName: "Lead",
    createdAt: 5000 + seq,
    ...spec,
  };
}

export function pit(team: number, fields: Record<string, unknown>, extra: Partial<PitReport> = {}): PitReport {
  seq++;
  return {
    id: `p${seq}`,
    updatedAt: 3000 + seq,
    deletedAt: null,
    eventKey: EVENT,
    team,
    scoutId: "pat",
    scoutName: "Pat",
    fields,
    createdAt: 3000 + seq,
    ...extra,
  };
}

export function tbaMatch(
  suffix: string,
  red: number[],
  blue: number[],
  breakdown: { red: Record<string, unknown>; blue: Record<string, unknown> } | null = null,
): TbaMatch {
  const p = /^(qm|qf|sf|f)(\d+)(?:m(\d+))?$/.exec(suffix)!;
  return {
    key: mk(suffix),
    comp_level: p[1] as TbaMatch["comp_level"],
    set_number: p[1] === "qm" ? 1 : Number(p[2]),
    match_number: p[1] === "qm" ? Number(p[2]) : Number(p[3]),
    event_key: EVENT,
    alliances: {
      red: { score: 0, team_keys: red.map((t) => `frc${t}`) },
      blue: { score: 0, team_keys: blue.map((t) => `frc${t}`) },
    },
    winning_alliance: "",
    time: null,
    predicted_time: null,
    actual_time: null,
    score_breakdown: breakdown,
    videos: [],
  };
}

/** Every TapRef must point at a real, not-undone tap in its report, with the corrected `t`. */
export function expectRealEvidence(evidence: TapRef[], reports: (Report | EffectiveReport)[]) {
  const byId = new Map(reports.map((r) => [r.id, r]));
  for (const e of evidence) {
    const r = byId.get(e.reportId);
    expect(r, `report ${e.reportId}`).toBeDefined();
    const tap = r!.taps[e.tap];
    expect(tap, `tap ${e.tap} in ${e.reportId}`).toBeDefined();
    expect(tap.u).toBeUndefined();
    expect(tap.t).toBe(e.t);
  }
}

/** Every TapRef anywhere in a team's stats. */
export function allEvidence(stats: TeamStats): TapRef[] {
  const out: TapRef[] = [];
  for (const m of stats.matches) {
    for (const mm of Object.values(m.metrics)) {
      out.push(...mm.evidence);
      for (const sv of mm.byReport) out.push(...sv.evidence);
    }
  }
  for (const sum of Object.values(stats.metrics)) {
    for (const mm of sum.matches) out.push(...mm.evidence);
    if (sum.summary === "rate") out.push(...sum.evidence);
  }
  return out;
}
