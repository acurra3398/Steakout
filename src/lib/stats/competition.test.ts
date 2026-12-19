import { expect, it } from "vitest";
import { game } from "@/game";
import { compatibleReport, outstanding } from "@/lib/schedule";
import type { Report, Correction } from "@/lib/model";
import type { EventBundle } from "@/lib/tba/types";
import { eventStats, scoringTiers, validWindows } from "./index";
import { report, correction, tbaMatch, pit } from "./test-helpers";

const shot = { t: 400, c: "SV", d: 100 };
const row = (team: number, values: Partial<Report> = {}) => report({ team, match: "qm1", taps: [shot], ...values });
function run(reports: Report[], hub: Record<string, number> = {}, corrections: Correction[] = []) {
  const match = tbaMatch("qm1", [1, 2, 3], [4, 5, 6], { red: { hubScore: { teleopCount: 25, autoCount: 0, ...hub } }, blue: {} });
  return eventStats({ game, reports, corrections, pit: [pit(1, { teleopFuelClaim: 5 })], bundle: { matches: [match] } as EventBundle });
}
const totals = (stats: ReturnType<typeof run>) => [...stats.teams.values()].map((s) => s.matches[0].metrics.teleopFuel.value);

it("shares a partial cap once and reserves exact fuel before splitting the remainder", () => {
  expect(totals(run([row(1), row(2)]))).toEqual([12.5, 12.5]);
  const mixed = run([row(1, { taps: [{ t: 400, c: "FT" }] }), row(2), row(3)]);
  expect(totals(mixed)).toEqual([10, 7.5, 7.5]);
  expect(mixed.estimates[1].calibratedFrom).toBe(0);
  const conflict = run([row(1, { taps: [{ t: 400, c: "FT" }] }), row(2)], { teleopCount: 5 });
  expect(totals(conflict)).toEqual([10, 0]);
  expect(conflict.estimates[1].conflicts).toHaveLength(1);
});

it("averages independent observers once and excludes earlier replacements and no-show votes", () => {
  const stats = run([
    row(1, { taps: [] }),
    row(1),
    row(1, { scoutId: "b" }),
    row(2),
    row(2, { scoutId: "c", noShow: true }),
    row(3, { noShow: true }),
  ]);
  expect(totals(stats)).toEqual([12.5, 12.5, null]);
  expect(stats.teams.get(1)?.matches[0].reports).toHaveLength(2);
  expect(run([row(1, { game: "future" })]).teams.size).toBe(0);
});

it("separates unknown, observed zero and an attempted auto with zero official fuel", () => {
  const stats = run([
    row(1, { fields: { missed: ["teleop"] } }),
    row(2, { taps: [] }),
    row(3, {
      taps: [
        { ...shot, t: 10 },
        { t: 50, c: "FM" },
      ],
    }),
  ]);
  expect(totals(stats)).toEqual([null, 0, 0]);
  expect(stats.teams.get(1)?.metrics.points.n).toBe(0);
  expect(stats.teams.get(1)?.metrics.endgame.n).toBe(1);
  expect(stats.claims.get(1)?.[0].total).toBe(0);
  expect(stats.tba.alliance.some((c) => c.metric === "teleopFuel")).toBe(false);
  expect(stats.teams.get(3)?.matches[0].metrics.autoScored.value).toBe(false);
  expect(run([row(1, { taps: [{ ...shot, t: 10 }] })], { autoCount: 3 }).teams.get(1)?.metrics.autoScored.n).toBe(0);
});

it("keeps six fallback estimates provisional and suppresses flat tiers", () => {
  const stats = eventStats({
    game,
    reports: Array.from({ length: 6 }, (_, i) => report({ match: "qm" + (i + 1), team: 1, taps: [shot] })),
    corrections: [],
    pit: [],
  });
  expect(stats.teams.get(1)?.trust.points.level).toBe("yellow");
  expect(scoringTiers(run([1, 2, 3].map((n) => row(n, { taps: [] }))).teams, "points").size).toBe(0);
});

it("splits verified shift totals, prefers replay windows and falls back on unexplained increases", () => {
  const reports = [row(1), row(2, { taps: [{ ...shot, t: 600 }] }), row(3, { taps: [] })];
  const shifts = { transitionCount: 0, shift1Count: 5, shift2Count: 20, shift3Count: 0, shift4Count: 0, endgameCount: 0 };
  expect(totals(run(reports, shifts))).toEqual([5, 20, 0]);
  const windows = [
    { end: 50, fuel: 15 },
    { end: 163, fuel: 10 },
  ];
  const override = correction({ targetId: reports[0].id, kind: "field", value: { field: "teleopFuelWindows", value: windows } });
  expect(totals(run(reports, shifts, [override]))).toEqual([15, 10, 0]);
  expect(totals(run(reports, { ...shifts, shift1Count: 0, shift3Count: 5 }))).toEqual([12.5, 12.5, 0]);
  expect(validWindows(windows, 23, 163, 24)).toBe(false);
  expect(validWindows(windows.slice().reverse(), 23, 163, 25)).toBe(false);
});

it("does not complete a different scout or station, or use deleted and draft reports", () => {
  const mine = row(1);
  const other = row(1, { scoutId: "b" });
  const blue = row(1, { station: "blue3" });
  const seats = [mine, other, blue];
  expect(outstanding(seats, [mine, { ...other, deletedAt: 1 }, { ...blue, submittedAt: null }])).toEqual([other, blue]);
});

it("shows tower only in auto and endgame with the correct choices", () => {
  const tower = (phase: string) => game.actions.filter((a) => a.group === "tower" && a.phases?.includes(phase)).map((a) => a.code);
  expect(tower("auto")).toEqual(["AC", "EF"]);
  expect(tower("endgame")).toEqual(["E1", "E2", "E3", "EF"]);
  for (const phase of ["transition", "shift1", "shift2", "shift3", "shift4"]) expect(tower(phase)).toEqual([]);
});

it("uses a lead's tower correction without silently filling in missed fuel or changing the raw report", () => {
  const original = row(1, { fields: { missed: ["endgame"] } });
  const fix = correction({ targetId: original.id, kind: "field", value: { field: "verifiedTower", value: "3" } });
  const stats = run([original], {}, [fix]);
  const m = stats.teams.get(1)!.matches[0].metrics;
  expect(m.endgame.value).toBe(true);
  expect(m.climbLevel.value).toBe(3);
  expect(m.teleopFuel.value).toBeNull();
  expect(m.points.value).toBeNull();
  expect(original.fields.verifiedTower).toBeUndefined();
});

it("rejects missing, mismatched or unsupported event and match identities", () => {
  const valid = row(1);
  for (const matchKey of ["2026mdbob_qm0", "2026mdbob_sf1m0", "2026other_qm1", "qm1", "2026mdbob_undefined"]) {
    expect(compatibleReport({ ...valid, matchKey }, valid.eventKey, game)).toBe(false);
  }
  expect(compatibleReport({ ...valid, game: "other" }, valid.eventKey, game)).toBe(false);
  expect(compatibleReport(valid, valid.eventKey, game)).toBe(true);
});
