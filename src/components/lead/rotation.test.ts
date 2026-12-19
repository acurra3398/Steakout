import { describe, expect, it } from "vitest";
import { STATIONS, type Station } from "@/game/types";
import { assignmentId, autoFill, conflicts, diffSeats, focusTeams, setCell, type AssignRow, type PlanMatch, type Seat } from "./rotation";

const OUR = 686;

/** Match n with six made-up teams; put 686 in it at `ourAt`. */
function match(n: number, ourAt?: Station): PlanMatch {
  const teams = Object.fromEntries(STATIONS.map((s, i) => [s, 1000 + n * 10 + i])) as Record<Station, number>;
  if (ourAt) teams[ourAt] = OUR;
  return { key: `2026x_qm${n}`, teams };
}

const range = (from: number, to: number, ours: Record<number, Station> = {}) =>
  Array.from({ length: to - from + 1 }, (_, i) => match(from + i, ours[from + i]));

const scouts = (n: number) => Array.from({ length: n }, (_, i) => `s${i + 1}`);

function byMatch(seats: Seat[]) {
  const out = new Map<string, Seat[]>();
  for (const s of seats) out.set(s.matchKey, [...(out.get(s.matchKey) ?? []), s]);
  return out;
}

describe("autoFill", () => {
  it("never puts one scout on two robots in a match", () => {
    for (const n of [1, 3, 5, 6, 7, 8, 10, 13]) {
      for (const crew of [1, 4, 6, 8, 12]) {
        const seats = autoFill({ matches: range(1, 30, { 4: "red2", 11: "blue1", 20: "blue3" }), scouts: scouts(n), perShift: 5, crewSize: crew, ourTeam: OUR });
        const rows = seats.map((s, i) => ({ ...s, id: String(i) }));
        expect(conflicts(rows)).toEqual([]);
        for (const list of byMatch(seats).values()) {
          expect(new Set(list.map((s) => s.scoutId)).size).toBe(list.length);
        }
      }
    }
  });

  it("covers every robot once with six scouts", () => {
    const seats = autoFill({ matches: range(1, 12), scouts: scouts(6), perShift: 6, crewSize: 6, ourTeam: OUR });
    const grouped = byMatch(seats);
    expect(grouped.size).toBe(12);
    for (const list of grouped.values()) expect(list.map((s) => s.station).sort()).toEqual([...STATIONS].sort());
  });

  it("keeps a scout on one station for a whole shift, and moves them between shifts", () => {
    const seats = autoFill({ matches: range(1, 12), scouts: scouts(6), perShift: 6, crewSize: 6, ourTeam: OUR });
    const s1 = seats.filter((s) => s.scoutId === "s1");
    const first = new Set(s1.slice(0, 6).map((s) => s.station));
    const second = new Set(s1.slice(6).map((s) => s.station));
    expect(first.size).toBe(1);
    expect(second.size).toBe(1);
    expect([...first][0]).not.toBe([...second][0]);
  });

  it("gives breaks evenly when there are more scouts than seats", () => {
    const seats = autoFill({ matches: range(1, 40), scouts: scouts(8), perShift: 5, crewSize: 6, ourTeam: OUR });
    const count = new Map<string, number>();
    for (const s of seats) count.set(s.scoutId, (count.get(s.scoutId) ?? 0) + 1);
    // 8 shifts × 6 seats = 48 shifts worked over 8 scouts: exactly 6 each, 30 matches each.
    expect([...count.values()]).toEqual(Array(8).fill(30));
    // Every shift has exactly six people working.
    for (let shift = 0; shift < 8; shift++) {
      const keys = new Set(range(1 + shift * 5, 5 + shift * 5).map((m) => m.key));
      expect(new Set(seats.filter((s) => keys.has(s.matchKey)).map((s) => s.scoutId)).size).toBe(6);
    }
  });

  it("nobody rests two shifts in a row while others work two in a row", () => {
    const seats = autoFill({ matches: range(1, 30), scouts: scouts(9), perShift: 5, crewSize: 6, ourTeam: OUR });
    const shiftsOf = (scout: string) =>
      [0, 1, 2, 3, 4, 5].map((shift) => seats.some((s) => s.scoutId === scout && Number(s.matchKey.split("qm")[1]) > shift * 5 && Number(s.matchKey.split("qm")[1]) <= shift * 5 + 5));
    for (const s of scouts(9)) {
      const on = shiftsOf(s);
      for (let i = 1; i < on.length; i++) expect(on[i - 1] || on[i]).toBe(true);
    }
  });

  it("doubles up on our next partners and opponents with extra scouts", () => {
    const matches = range(1, 6, { 6: "red1" });
    // Match 2 has one robot that plays with or against us in match 6.
    matches[1].teams.blue2 = matches[5].teams.blue3;
    const seats = autoFill({ matches, scouts: scouts(8), perShift: 6, crewSize: 8, ourTeam: OUR });
    const focus = new Set(STATIONS.map((s) => matches[5].teams[s]).filter((t) => t !== OUR));
    const doubledIn = (m: PlanMatch) => {
      const list = seats.filter((s) => s.matchKey === m.key);
      return STATIONS.filter((st) => list.filter((s) => s.station === st).length === 2);
    };
    // Our match: both extra scouts on our partners and opponents.
    expect(doubledIn(matches[5]).length).toBe(2);
    for (const st of doubledIn(matches[5])) expect(focus.has(matches[5].teams[st])).toBe(true);
    // Before it: the one robot that matters gets a second scout.
    expect(doubledIn(matches[1])).toEqual(["blue2"]);
    // Nothing that matters: extra scouts rest.
    expect(doubledIn(matches[0])).toEqual([]);
  });

  it("extra scouts get a break in matches with no robot that matters", () => {
    const seats = autoFill({ matches: range(1, 3), scouts: scouts(7), perShift: 3, crewSize: 7, ourTeam: OUR });
    // 686 never plays: nothing to double, so six seats per match.
    for (const list of byMatch(seats).values()) expect(list.length).toBe(6);
  });

  it("in our own match, watches the least covered of our partners and opponents, never 686", () => {
    const m = match(1, "red1");
    const coverage = new Map([[m.teams.red2!, 3], [m.teams.red3!, 5], [m.teams.blue1!, 4], [m.teams.blue2!, 1], [m.teams.blue3!, 3]]);
    const plan = autoFill({ matches: [m], coverage, scouts: scouts(2), perShift: 3, crewSize: 2, ourTeam: OUR });
    const stations = plan.map((s) => s.station);
    expect(stations).toContain("blue2");
    expect(stations).not.toContain("red1");
    expect(coverage.has(OUR)).toBe(false);
  });

  it("puts upcoming partners and opponents ahead of teams nobody has seen", () => {
    const matches = [match(1), match(2, "blue2")];
    matches[0].teams.red3 = matches[1].teams.red1!;
    matches[0].teams.blue1 = matches[1].teams.blue3!;
    // Those two have been seen plenty; the other four never.
    const coverage = new Map([[matches[0].teams.red3!, 6], [matches[0].teams.blue1!, 6]]);
    const seats = autoFill({ matches, coverage, scouts: scouts(2), perShift: 2, crewSize: 2, ourTeam: OUR });
    const first = seats.filter((s) => s.matchKey === matches[0].key).map((s) => s.station).sort();
    expect(first).toEqual(["blue1", "red3"]);
  });

  it("leaves skipped teams for last, unless they play with or against us soon", () => {
    const matches = [match(1), match(2, "blue2")];
    matches[0].teams.red3 = matches[1].teams.red1!;
    const skip = new Set([matches[0].teams.red1!, matches[0].teams.red2!, matches[0].teams.red3!]);
    const seats = autoFill({ matches: [matches[0]], schedule: matches, skip, scouts: scouts(4), perShift: 1, crewSize: 4, ourTeam: OUR });
    const stations = seats.map((s) => s.station).sort();
    // red3 is skipped but is in our next match, so it stays; red1 and red2 drop out.
    expect(stations).toEqual(["blue1", "blue2", "blue3", "red3"]);
  });

  it("counts planned observations when the same robots return later in the range", () => {
    const m = match(1);
    const plan = autoFill({ matches: [m, { ...m, key: "2026x_qm2" }], scouts: scouts(3), perShift: 3, crewSize: 3, ourTeam: OUR });
    expect(new Set(plan.map((s) => s.station)).size).toBe(6);
  });

  it("watches upcoming partners and opponents first", () => {
    const matches = [match(1), match(2, "blue2")];
    // Make match 1 share two teams with our match 2.
    matches[0].teams.red3 = matches[1].teams.red1!;
    matches[0].teams.blue1 = matches[1].teams.blue3!;
    const seats = autoFill({ matches, scouts: scouts(2), perShift: 2, crewSize: 2, ourTeam: OUR });
    const first = seats.filter((s) => s.matchKey === matches[0].key).map((s) => s.station).sort();
    expect(first).toEqual(["blue1", "red3"]);
  });

  it("skips our own robot when doubling", () => {
    const matches = range(1, 1, { 1: "blue1" });
    const seats = autoFill({ matches, scouts: scouts(12), perShift: 1, crewSize: 12, ourTeam: OUR });
    expect(seats.filter((s) => s.station === "blue1").length).toBe(1);
    expect(seats.length).toBe(11);
  });

  it("handles no scouts and no matches", () => {
    expect(autoFill({ matches: range(1, 3), scouts: [], perShift: 3, crewSize: 6, ourTeam: OUR })).toEqual([]);
    expect(autoFill({ matches: [], scouts: scouts(4), perShift: 3, crewSize: 6, ourTeam: OUR })).toEqual([]);
  });
});

describe("focusTeams", () => {
  it("scores our next match 2 and the one after 1, at or after each match", () => {
    const schedule = range(1, 5, { 2: "red1", 4: "blue1" });
    const f = focusTeams(schedule, OUR);
    expect(f.get(schedule[0].key)!.get(schedule[1].teams.blue2!)).toBe(2);
    expect(f.get(schedule[0].key)!.get(schedule[3].teams.red2!)).toBe(1);
    // Match 2 is ours: its own partners and opponents matter most.
    expect(f.get(schedule[1].key)!.get(schedule[1].teams.blue3!)).toBe(2);
    expect(f.get(schedule[2].key)!.get(schedule[3].teams.red3!)).toBe(2);
    expect(f.get(schedule[4].key)!.size).toBe(0);
    expect(f.get(schedule[0].key)!.has(OUR)).toBe(false);
  });
});

describe("diffSeats and setCell", () => {
  const row = (matchKey: string, station: Station, scoutId: string, extra: Partial<AssignRow> = {}): AssignRow => ({
    id: assignmentId(matchKey, station, scoutId),
    matchKey,
    station,
    scoutId,
    deletedAt: null,
    ...extra,
  });

  it("keeps what matches, removes the rest and duplicates, adds what's new", () => {
    const existing = [row("m1", "red1", "a"), { ...row("m1", "red1", "a"), id: "dup" }, row("m1", "red2", "b"), row("m1", "red3", "c", { deletedAt: 5 })];
    const { remove, add } = diffSeats(existing, [
      { matchKey: "m1", station: "red1", scoutId: "a" },
      { matchKey: "m1", station: "red3", scoutId: "c" },
    ]);
    expect(remove.map((r) => r.id).sort()).toEqual(["dup", "m1:red2:b"]);
    expect(add).toEqual([{ matchKey: "m1", station: "red3", scoutId: "c" }]);
  });

  it("is a no-op when nothing changes, so saving twice adds nothing", () => {
    const rows = [row("m1", "red1", "a"), row("m1", "blue1", "b")];
    expect(diffSeats(rows, rows)).toEqual({ remove: [], add: [] });
  });

  it("replaces a cell and moves a scout from another robot in the same match", () => {
    const rows = [row("m1", "red1", "a"), row("m1", "red2", "b"), row("m2", "red2", "b")];
    const { remove, add } = setCell(rows, "m1", "red1", ["b"]);
    expect(remove.map((r) => r.id).sort()).toEqual(["m1:red1:a", "m1:red2:b"]);
    expect(add).toEqual([{ matchKey: "m1", station: "red1", scoutId: "b" }]);
  });

  it("double-assigns and clears", () => {
    const rows = [row("m1", "red1", "a")];
    expect(setCell(rows, "m1", "red1", ["a", "b"])).toEqual({ remove: [], add: [{ matchKey: "m1", station: "red1", scoutId: "b" }] });
    expect(setCell(rows, "m1", "red1", []).remove.map((r) => r.id)).toEqual(["m1:red1:a"]);
  });
});

describe("conflicts", () => {
  it("finds a scout on two robots in one match and ignores deleted rows", () => {
    const rows: AssignRow[] = [
      { id: "1", matchKey: "m1", station: "red1", scoutId: "a" },
      { id: "2", matchKey: "m1", station: "blue2", scoutId: "a" },
      { id: "3", matchKey: "m1", station: "red1", scoutId: "a" },
      { id: "4", matchKey: "m2", station: "red1", scoutId: "a" },
      { id: "5", matchKey: "m2", station: "red2", scoutId: "a", deletedAt: 1 },
    ];
    expect(conflicts(rows)).toEqual([{ matchKey: "m1", scoutId: "a", stations: ["red1", "blue2"] }]);
  });
});

it("focuses on just the two previous appearances and optionally watches us", () => {
  const matches = range(1,4,{4:"red1"});
  for (const m of matches) m.teams.blue3 = 254;
  const plan = autoFill({matches, scouts:scouts(6),perShift:2,crewSize:6,ourTeam:OUR,focusOnly:true,watchUs:true});
  expect(plan.map(a => [a.matchKey,a.station])).toEqual([
    [matches[1].key,"blue3"],[matches[2].key,"blue3"],[matches[3].key,"red1"],
  ]);
});

it("carries earlier assignments into the next batch and respects availability", () => {
  const schedule = range(1,6);
  const plan = autoFill({schedule,matches:schedule.slice(2),scouts:scouts(3),perShift:2,crewSize:1,ourTeam:OUR,
    previous:schedule.slice(0,2).map(m => ({matchKey:m.key,scoutId:"s1",station:"red1"})),
    available:new Map([["s2",new Set(schedule.slice(4).map(m=>m.key))]])});
  expect(plan.map(a => a.scoutId)).toEqual(["s3","s3","s2","s2"]);
});
