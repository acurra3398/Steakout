import type { GameConfig, TapRef } from "@/game/types";
import type { TbaMatch } from "@/lib/tba/types";
import type { TeamMatch, TeamStats } from "./team";

type Value = number | boolean | null;
type Color = "red" | "blue";
const COLORS: Color[] = ["red", "blue"];

/** One scout's report checked against TBA. */
export interface ReportCheck {
  reportId: string;
  scoutId: string;
  scoutName: string;
  scouted: number | boolean;
  agree: boolean;
}

/** One robot, one match, one metric checked against TBA's per-robot data. */
export interface RobotCheckResult {
  matchKey: string;
  team: number;
  color: Color;
  /** Position in TBA's team_keys, 1–3. */
  robot: 1 | 2 | 3;
  metric: string;
  label: string;
  official: number | boolean;
  /** The scouts combined (see MatchMetric). */
  scouted: number | boolean;
  agree: boolean;
  evidence: TapRef[];
  /** Each scout on the robot, checked on their own. */
  reports: ReportCheck[];
}

/** One alliance, one match, one metric: the three robots' sum against TBA's total. */
export interface AllianceCheckResult {
  matchKey: string;
  color: Color;
  metric: string;
  label: string;
  official: number;
  scouted: number;
  /** official × tolerance. */
  allowed: number;
  ok: boolean;
  teams: { team: number; value: number; reportIds: string[] }[];
  /** Every counted report on the alliance. All of them get "alliance total off" when !ok. */
  reportIds: string[];
  evidence: TapRef[];
}

export interface ScoutAccuracy {
  scoutId: string;
  scoutName: string;
  /** Robot checks this scout's reports were part of. */
  checks: number;
  agreed: number;
  /** agreed / checks. Null with no checks. */
  rate: number | null;
  /** Alliance checks this scout's reports were part of, and how many came out off. */
  allianceChecks: number;
  allianceOff: number;
}

export interface TeamTbaChecks {
  robot: RobotCheckResult[];
  /** Alliance checks this team was part of. */
  alliance: AllianceCheckResult[];
}

export interface TbaChecks {
  robot: RobotCheckResult[];
  alliance: AllianceCheckResult[];
  /** reportId → the failed alliance checks on its alliance ("alliance total off"). */
  allianceOff: Map<string, AllianceCheckResult[]>;
  byTeam: Map<number, TeamTbaChecks>;
  scoutAccuracy: ScoutAccuracy[];
  /** Scouted robots TBA doesn't list in that match: probably the wrong team. */
  notInMatch: { matchKey: string; team: number; reportIds: string[] }[];
}

export const emptyTbaChecks = (): TbaChecks => ({
  robot: [],
  alliance: [],
  allianceOff: new Map(),
  byTeam: new Map(),
  scoutAccuracy: [],
  notInMatch: [],
});

const teamNumber = (key: string) => Number(key.replace(/^frc/, "").replace(/[A-Z]$/, ""));

/** Equal means agree. A number against a yes/no compares "more than 0". */
export function sameValue(official: number | boolean, scouted: number | boolean): boolean {
  if (typeof official === typeof scouted) return official === scouted;
  const asBool = (v: number | boolean) => (typeof v === "boolean" ? v : v > 0);
  return asBool(official) === asBool(scouted);
}

const cleanOfficial = (v: unknown): number | boolean | null =>
  typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) ? v : null;

/**
 * Checks scouted data against TBA's score breakdowns. Only matches that have a
 * `score_breakdown` are checked.
 *
 * Per robot: every `game.tbaRobotChecks` on every scouted robot. Robots whose
 * metric is null (no-show) are skipped.
 *
 * Per alliance: every `game.tbaAllianceChecks` when all three robots were
 * scouted. A no-show robot adds 0. Off when |sum − official| > tolerance × official.
 */
export function tbaChecks(game: GameConfig, teams: Map<number, TeamStats>, matches: TbaMatch[]): TbaChecks {
  const out = emptyTbaChecks();
  const byMatch = new Map<string, Map<number, TeamMatch>>();
  for (const s of teams.values()) {
    for (const m of s.matches) {
      let row = byMatch.get(m.matchKey);
      if (!row) byMatch.set(m.matchKey, (row = new Map()));
      row.set(s.team, m);
    }
  }

  const teamChecks = (team: number) => {
    let t = out.byTeam.get(team);
    if (!t) out.byTeam.set(team, (t = { robot: [], alliance: [] }));
    return t;
  };
  const scouts = new Map<string, ScoutAccuracy>();
  const scout = (id: string, name: string) => {
    let s = scouts.get(id);
    if (!s) scouts.set(id, (s = { scoutId: id, scoutName: name, checks: 0, agreed: 0, rate: null, allianceChecks: 0, allianceOff: 0 }));
    return s;
  };

  for (const match of matches) {
    const scouted = byMatch.get(match.key);
    if (!scouted) continue;

    const onField = new Set(COLORS.flatMap((c) => match.alliances[c]?.team_keys.map(teamNumber) ?? []));
    for (const [team, tm] of scouted) {
      if (!onField.has(team)) out.notInMatch.push({ matchKey: match.key, team, reportIds: tm.reports.map((r) => r.reportId) });
    }

    const breakdown = match.score_breakdown;
    if (!breakdown) continue;

    for (const color of COLORS) {
      const bd = breakdown[color];
      const keys = match.alliances[color]?.team_keys ?? [];
      if (!bd) continue;

      // Per robot.
      keys.slice(0, 3).forEach((key, i) => {
        const team = teamNumber(key);
        const tm = scouted.get(team);
        if (!tm) return;
        const robot = (i + 1) as 1 | 2 | 3;
        for (const check of game.tbaRobotChecks) {
          const mm = tm.metrics[check.metric];
          if (!mm || mm.value === null) continue;
          const official = cleanOfficial(check.official(bd, robot));
          if (official === null) continue;
          const reports: ReportCheck[] = [];
          for (const sv of mm.byReport) {
            if (sv.value === null) continue;
            // A reviewed outcome no longer measures the original scout's agreement.
            const changed = tm.reports.find(r => r.reportId === sv.reportId)?.report.fieldsChanged;
            if (changed?.includes(check.metric === "autoClimb" ? "verifiedAutoClimb" : "verifiedTower")) continue;
            const agree = sameValue(official, sv.value);
            reports.push({ reportId: sv.reportId, scoutId: sv.scoutId, scoutName: sv.scoutName, scouted: sv.value, agree });
            const acc = scout(sv.scoutId, sv.scoutName);
            acc.checks++;
            if (agree) acc.agreed++;
          }
          const result: RobotCheckResult = {
            matchKey: match.key,
            team,
            color,
            robot,
            metric: check.metric,
            label: check.label,
            official,
            scouted: mm.value,
            agree: sameValue(official, mm.value),
            evidence: mm.evidence,
            reports,
          };
          out.robot.push(result);
          teamChecks(team).robot.push(result);
        }
      });

      // Per alliance.
      if (keys.length < 3) continue;
      const trio = keys.slice(0, 3).map((k) => ({ team: teamNumber(k), tm: scouted.get(teamNumber(k)) }));
      if (trio.some((x) => !x.tm)) continue;
      for (const check of game.tbaAllianceChecks) {
        const raw = check.official(bd);
        if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
        // Fuel worked out from this same official count can't be checked against it.
        if (trio.some(({ tm }) => tm!.metrics[check.metric]?.estimated || (!tm!.noShow && tm!.metrics[check.metric]?.value == null))) continue;
        const parts = trio.map(({ team, tm }) => {
          const mm = tm!.metrics[check.metric];
          const v: Value = mm?.value ?? null;
          return {
            team,
            value: v === null ? 0 : typeof v === "boolean" ? (v ? 1 : 0) : v,
            reportIds: tm!.reports.map((r) => r.reportId),
            evidence: mm?.evidence ?? [],
          };
        });
        const sum = parts.reduce((a, p) => a + p.value, 0);
        const allowed = check.tolerance * Math.abs(raw);
        const result: AllianceCheckResult = {
          matchKey: match.key,
          color,
          metric: check.metric,
          label: check.label,
          official: raw,
          scouted: sum,
          allowed,
          ok: Math.abs(sum - raw) <= allowed + 1e-9,
          teams: parts.map(({ team, value, reportIds }) => ({ team, value, reportIds })),
          reportIds: parts.flatMap((p) => p.reportIds),
          evidence: parts.flatMap((p) => p.evidence).sort((a, b) => a.t - b.t),
        };
        out.alliance.push(result);
        for (const { team, tm } of trio) {
          teamChecks(team).alliance.push(result);
          for (const r of tm!.reports) {
            const acc = scout(r.scoutId, r.scoutName);
            acc.allianceChecks++;
            if (!result.ok) acc.allianceOff++;
          }
        }
        if (!result.ok) {
          for (const id of result.reportIds) {
            const list = out.allianceOff.get(id) ?? [];
            list.push(result);
            out.allianceOff.set(id, list);
          }
        }
      }
    }
  }

  out.scoutAccuracy = [...scouts.values()]
    .map((s) => ({ ...s, rate: s.checks ? s.agreed / s.checks : null }))
    .sort((a, b) => a.scoutName.localeCompare(b.scoutName) || a.scoutId.localeCompare(b.scoutId));
  return out;
}
