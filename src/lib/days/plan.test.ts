import { describe, expect, it, vi } from "vitest";
import type { EventBundle } from "@/lib/tba/types";
import { ackCurrent, beThereBy, copyRoles, dayMessage, dayName, daySignature, eventDays, sendTargets } from "./plan";

vi.mock("server-only", () => ({}));
const { sendDay } = await import("./server");
type Deps = import("./server").DaySendDeps;

describe("event days", () => {
  it("lists every day from start to end", () => {
    expect(eventDays("2027-03-05", "2027-03-07")).toEqual(["2027-03-05", "2027-03-06", "2027-03-07"]);
    expect(eventDays("2027-02-28", "2027-03-01")).toEqual(["2027-02-28", "2027-03-01"]);
  });

  it("copes with a one-day event, a missing end, and nonsense", () => {
    expect(eventDays("2027-03-05", "2027-03-05")).toEqual(["2027-03-05"]);
    expect(eventDays("2027-03-05", null)).toEqual(["2027-03-05"]);
    expect(eventDays("2027-03-05", "2027-03-01")).toEqual(["2027-03-05"]);
    expect(eventDays(null, "2027-03-01")).toEqual([]);
    expect(eventDays("2027-03-01", "2027-12-31")).toHaveLength(7);
  });

  it("names days without time zone surprises", () => {
    expect(dayName("2027-03-06")).toBe("Saturday");
    expect(dayName("2027-03-07")).toBe("Sunday");
  });
});

describe("be there by", () => {
  it("is 15 minutes before each day's first match, in the event's time zone", () => {
    const at = (iso: string) => Date.parse(iso) / 1000;
    const bundle = {
      event: { timezone: "America/New_York" },
      matches: [
        { time: at("2027-03-06T13:47:00Z"), predicted_time: null },
        { time: at("2027-03-06T13:40:00Z"), predicted_time: null },
        { time: null, predicted_time: at("2027-03-07T14:02:00Z") },
        { time: null, predicted_time: null },
      ],
    } as unknown as EventBundle;
    const by = beThereBy(bundle);
    expect(by.get("2027-03-06")).toBe("8:25 AM"); // 8:40 EST minus 15
    expect(by.get("2027-03-07")).toBe("8:45 AM"); // 9:02 EST minus 15, rounded down to 5 min
    expect(by.size).toBe(2);
  });
});

describe("messages", () => {
  it("tells each person their own status", () => {
    expect(dayMessage({ day: "2027-03-06", role: "match", by: "8:30 AM" })).toEqual({
      title: "Saturday: you're scouting matches",
      body: "Be in the stands by 8:30 AM. Open Steakout and tap Got it.",
    });
    expect(dayMessage({ day: "2027-03-06", role: "off", by: "8:30 AM" }).title).toBe("Saturday: you're off scouting");
    expect(dayMessage({ day: "2027-03-06", role: "pit", by: null, note: "Bring a tape measure" }).body).toBe(
      "Your teams will be in Steakout. Bring a tape measure. Open Steakout and tap Got it.",
    );
  });

  it("signs what changes the message, and ignores the time for people who are off", () => {
    expect(daySignature({ role: "match", by: "8:30 AM" })).not.toBe(daySignature({ role: "match", by: "9:00 AM" }));
    expect(daySignature({ role: "off", by: "8:30 AM" })).toBe(daySignature({ role: "off", by: "9:00 AM" }));
    expect(daySignature({ role: "pit", note: " x " })).toBe(daySignature({ role: "pit", note: "x" }));
  });
});

describe("who a send reaches", () => {
  const rows = [
    { memberId: "a", signature: "1" },
    { memberId: "b", signature: "2" },
    { memberId: "c", signature: "3" },
  ];
  it("skips people already told the same thing, unless sending again to everyone", () => {
    const last = new Map([
      ["a", "1"],
      ["b", "old"],
    ]);
    expect(sendTargets(rows, last, false).map((r) => r.memberId)).toEqual(["b", "c"]);
    expect(sendTargets(rows, last, true).map((r) => r.memberId)).toEqual(["a", "b", "c"]);
  });

  it("counts a Got it only for the role they saw", () => {
    expect(ackCurrent({ role: "match" }, { role: "match", deletedAt: null })).toBe(true);
    expect(ackCurrent({ role: "off" }, { role: "match", deletedAt: null })).toBe(false);
    expect(ackCurrent(null, { role: "match", deletedAt: null })).toBe(false);
    expect(ackCurrent({ role: "match" }, null)).toBe(false);
  });

  it("copies the day before, without deleted rows", () => {
    const roles = copyRoles([
      { memberId: "a", role: "pit", deletedAt: null },
      { memberId: "b", role: "off", deletedAt: 5 },
    ]);
    expect([...roles]).toEqual([["a", "pit"]]);
  });
});

describe("sendDay", () => {
  function fake(plan: { memberId: string; role: "match" | "pit" | "off"; note: string | null }[], fail = new Set<string>()) {
    const told = new Map<string, string>();
    const delivered: string[] = [];
    const deps: Deps = {
      plan: async () => plan,
      members: async () => [
        { id: "a", via: "code" },
        { id: "b", via: "code" },
        { id: "c", via: "code" },
      ],
      claim: async (rows, force) => {
        const won: string[] = [];
        for (const r of rows) {
          if (!force && told.get(r.member_id) === r.signature) continue;
          told.set(r.member_id, r.signature);
          won.push(r.member_id);
        }
        return won;
      },
      release: async (_e, _d, id) => void told.delete(id),
      deliver: async (messages) =>
        messages.map((m) => {
          delivered.push(`${m.memberId}:${m.push.title}`);
          return fail.has(m.memberId) ? { channels: [], attempted: 1 } : { channels: ["push"], attempted: 1 };
        }),
    };
    return { deps, delivered, plan };
  }
  const input = { eventKey: "2027mnbt", day: "2027-03-06", by: "8:30 AM", force: false, origin: "https://x.dev" };

  it("tells everyone once, then only people whose plan changed", async () => {
    const f = fake([
      { memberId: "a", role: "match", note: null },
      { memberId: "b", role: "off", note: null },
      { memberId: "gone", role: "match", note: null },
    ]);
    expect(await sendDay(input, f.deps)).toEqual({ sent: 2, appOnly: 0, unchanged: 0, failed: 0 });
    expect(f.delivered).toEqual(["a:Saturday: you're scouting matches", "b:Saturday: you're off scouting"]);

    expect(await sendDay(input, f.deps)).toEqual({ sent: 0, appOnly: 0, unchanged: 2, failed: 0 });
    f.plan[1].role = "pit";
    expect(await sendDay(input, f.deps)).toEqual({ sent: 1, appOnly: 0, unchanged: 1, failed: 0 });
    expect(f.delivered.at(-1)).toBe("b:Saturday: you're pit scouting");
  });

  it("sends to everyone again when asked", async () => {
    const f = fake([{ memberId: "a", role: "match", note: null }]);
    await sendDay(input, f.deps);
    expect((await sendDay({ ...input, force: true }, f.deps)).sent).toBe(1);
    expect(f.delivered).toHaveLength(2);
  });

  it("retries people whose every channel failed", async () => {
    const fail = new Set(["a"]);
    const f = fake([{ memberId: "a", role: "match", note: null }], fail);
    expect((await sendDay(input, f.deps)).failed).toBe(1);
    fail.clear();
    expect((await sendDay(input, f.deps)).sent).toBe(1);
  });
});
