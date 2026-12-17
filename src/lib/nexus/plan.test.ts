import { describe, expect, it } from "vitest";
import { alertBody, pushPayload, slackText, shiftRange } from "./message";
import { normalizeStatus } from "./normalize";
import { groupShifts, matchOrder, nextUp, planAlerts, type PlanAssignment } from "./plan";
import type { NexusStatus } from "./types";

const EV = "2027mnbt";
const MIN = 60_000;
const T0 = 1_800_000_000_000;
const key = (n: number) => `${EV}_qm${n}`;

/** Quals 1..n, one every 8 minutes; match `onField` starts at T0. */
function status(opts: { n?: number; onField?: number; nowQueuing?: number | null; statuses?: Record<number, string> } = {}): NexusStatus {
  const { n = 60, onField = 40, nowQueuing = null, statuses = {} } = opts;
  const matches = Array.from({ length: n }, (_, i) => {
    const num = i + 1;
    return {
      label: `Qualification ${num}`,
      status: statuses[num] ?? null,
      redTeams: [`${num}1`, `${num}2`, `${num}3`],
      blueTeams: [`${num}4`, `${num}5`, `${num}6`],
      times: { estimatedStartTime: T0 + (num - onField) * 8 * MIN },
    };
  });
  return normalizeStatus(
    { eventKey: EV, dataAsOfTime: T0, nowQueuing: nowQueuing ? `Qualification ${nowQueuing}` : null, matches },
    EV,
  )!;
}

const assign = (scoutId: string, nums: number[], station = "blue3"): PlanAssignment[] =>
  nums.map((n) => ({ scoutId, matchKey: key(n), station }));

describe("groupShifts", () => {
  const order = Array.from({ length: 60 }, (_, i) => key(i + 1));

  it("makes one shift from a run of matches", () => {
    const shifts = groupShifts(assign("a", [43, 44, 45, 46]), order);
    expect(shifts).toHaveLength(1);
    expect(shifts[0].matches.map((m) => m.matchKey)).toEqual([43, 44, 45, 46].map(key));
  });

  it("keeps one match off inside the shift, splits on longer breaks", () => {
    expect(groupShifts(assign("a", [43, 44, 46, 47]), order)).toHaveLength(1);
    const split = groupShifts(assign("a", [43, 44, 47, 48]), order);
    expect(split.map((s) => s.matches.map((m) => m.matchKey))).toEqual([
      [key(43), key(44)],
      [key(47), key(48)],
    ]);
  });

  it("sorts, ignores a second station in the same match, and keeps scouts apart", () => {
    const shifts = groupShifts(
      [...assign("a", [45, 43, 44]), { scoutId: "a", matchKey: key(44), station: "red1" }, ...assign("b", [44])],
      order,
    );
    const a = shifts.find((s) => s.scoutId === "a")!;
    expect(a.matches.map((m) => m.matchKey)).toEqual([43, 44, 45].map(key));
    expect(a.matches[1].station).toBe("blue3");
    expect(shifts.find((s) => s.scoutId === "b")!.matches).toHaveLength(1);
  });

  it("orders playoffs after quals", () => {
    const order2 = matchOrder(null, [
      { scoutId: "a", matchKey: `${EV}_sf1m1`, station: "red1" },
      { scoutId: "a", matchKey: key(60), station: "red1" },
      { scoutId: "a", matchKey: `${EV}_f1m1`, station: "red1" },
    ]);
    expect(order2).toEqual([key(60), `${EV}_sf1m1`, `${EV}_f1m1`]);
  });
});

describe("planAlerts timing", () => {
  const headsUpMs = 15 * MIN;

  it("waits until the shift's first match is inside the heads-up time", () => {
    // Q43 starts at T0 + 24 min. Q40 on the field now.
    const s = status();
    expect(planAlerts({ status: s, assignments: assign("a", [43, 44]), now: T0, headsUpMs })).toEqual([]);
    const at = T0 + 24 * MIN - 15 * MIN;
    const alerts = planAlerts({ status: s, assignments: assign("a", [43, 44]), now: at, headsUpMs });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].shiftKey).toBe(key(43));
    expect(alerts[0].first).toMatchObject({ short: "Q43", station: "blue3", team: "436", startAt: T0 + 24 * MIN });
  });

  it("goes early when the match starts queuing first", () => {
    const queued = status({ statuses: { 43: "Now queuing" } });
    expect(planAlerts({ status: queued, assignments: assign("a", [43]), now: T0, headsUpMs })).toHaveLength(1);
    const byNowQueuing = status({ nowQueuing: 44 });
    expect(planAlerts({ status: byNowQueuing, assignments: assign("a", [43]), now: T0, headsUpMs })).toHaveLength(1);
    const soon = status({ statuses: { 43: "Queuing soon" } });
    expect(planAlerts({ status: soon, assignments: assign("a", [43]), now: T0, headsUpMs })).toEqual([]);
  });

  it("sends one alert per shift, not per match", () => {
    const s = status({ onField: 43 });
    const alerts = planAlerts({ status: s, assignments: assign("a", [43, 44, 45, 46, 50, 51]), now: T0 - 10 * MIN, headsUpMs });
    expect(alerts.map((a) => a.shiftKey)).toEqual([key(43)]);
    expect(shiftRange(alerts[0])).toBe("Q43–Q46");
  });

  it("keeps the same dedupe key while the shift goes on, and tells a late scout what's left", () => {
    const s = status({ onField: 43 });
    // Q43 started 5 min ago, nothing was sent: still tell them, about Q44 on.
    const late = planAlerts({ status: s, assignments: assign("a", [43, 44, 45]), now: T0 + 5 * MIN, headsUpMs });
    expect(late).toHaveLength(1);
    expect(late[0].shiftKey).toBe(key(43));
    expect(late[0].first.short).toBe("Q44");
    expect(shiftRange(late[0])).toBe("Q44–Q45");
  });

  it("stays quiet about a shift that began long ago or is over", () => {
    const s = status({ onField: 43 });
    expect(planAlerts({ status: s, assignments: assign("a", [43, 44, 45, 46]), now: T0 + 20 * MIN, headsUpMs })).toEqual([]);
    expect(planAlerts({ status: s, assignments: assign("a", [40, 41]), now: T0, headsUpMs })).toEqual([]);
  });

  it("skips matches Nexus doesn't list", () => {
    const s = status({ n: 30 });
    expect(planAlerts({ status: s, assignments: assign("a", [43]), now: T0, headsUpMs })).toEqual([]);
  });

  it("uses the head scout's heads-up time", () => {
    const s = status(); // Q43 starts at T0 + 24 min
    expect(planAlerts({ status: s, assignments: assign("a", [43]), now: T0, headsUpMs: 25 * MIN })).toHaveLength(1);
    expect(planAlerts({ status: s, assignments: assign("a", [43]), now: T0, headsUpMs: 20 * MIN })).toEqual([]);
  });
});

describe("alert wording", () => {
  const s = status({ onField: 43 });
  const [a] = planAlerts({ status: s, assignments: assign("a", [43, 44, 45, 46]), now: T0 - 10 * MIN, headsUpMs: 15 * MIN });

  it("reads like the spec", () => {
    expect(alertBody(a, () => "10:42")).toBe("You're scouting Q43–Q46, starting about 10:42. Q43: Blue 3, 436.");
  });

  it("leaves the time to the phone in push, and links back to Nexus in Slack", () => {
    const p = pushPayload(a);
    expect(p.body).toContain("starting about {time}");
    expect(p.at).toBe(T0);
    expect(p.url).toBe(`/scout?match=${key(43)}&station=blue3`);
    expect(p.tag).toBe(`shift:${key(43)}`);
    const text = slackText(a, { origin: "https://x.dev", nexusUrl: "https://frc.nexus/en/event/2027mnbt" });
    expect(text).toMatch(/^Head to the stands: you're scouting Q43–Q46, starting about <!date\^\d+\^\{time\}\|soon>\./);
    expect(text).toContain("<https://frc.nexus/en/event/2027mnbt|frc.nexus>");
  });
});

describe("nextUp (the banner)", () => {
  it("finds the next match that hasn't started and says whether it's time", () => {
    const s = status({ onField: 43 });
    const far = nextUp(s, assign("a", [45, 43]), T0 - 30 * MIN, 15 * MIN)!;
    expect(far.assignment.matchKey).toBe(key(43));
    expect(far.due).toBe(false);
    const near = nextUp(s, assign("a", [45, 43]), T0 - 5 * MIN, 15 * MIN)!;
    expect(near.due).toBe(true);
    const after = nextUp(s, assign("a", [45, 43]), T0 + 2 * MIN, 15 * MIN)!;
    expect(after.assignment.matchKey).toBe(key(45));
  });
});
