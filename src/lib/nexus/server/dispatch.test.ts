import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { alertConfig, dispatch } = await import("./dispatch");
const { tokensMatch } = await import("./token");
const { mergeMatch } = await import("./state");
const { createCache } = await import("./api");
type Deps = import("./dispatch").DispatchDeps;
type ClaimRow = import("./dispatch").ClaimRow;
type Delivery = import("./dispatch").Delivery;

const EV = "2027mnbt";
const MIN = 60_000;
const T0 = 1_800_000_000_000;
const key = (n: number) => `${EV}_qm${n}`;

const raw = (dataAsOfTime = T0, eventKey = EV) => ({
  eventKey,
  dataAsOfTime,
  nowQueuing: null,
  matches: Array.from({ length: 50 }, (_, i) => ({
    label: `Qualification ${i + 1}`,
    status: null,
    redTeams: ["1", "2", "3"],
    blueTeams: ["4", "5", "6"],
    times: { estimatedStartTime: T0 + (i + 1 - 40) * 8 * MIN },
  })),
});

/** An in-memory stand-in for Supabase with the same unique key as notifications_sent. */
function fakeDeps(opts: { settings?: Partial<import("./dispatch").SettingsRow> | null; deliver?: (n: number) => Delivery } = {}) {
  const sent = new Map<string, ClaimRow & { channels?: string[] }>();
  const delivered: string[] = [];
  const id = (r: Pick<ClaimRow, "event_key" | "scout_id" | "match_key" | "kind">) =>
    `${r.event_key}|${r.scout_id}|${r.match_key}|${r.kind}`;
  const deps: Deps = {
    settings: async () =>
      opts.settings === null
        ? null
        : { event_key: EV, nexus_alerts: null, nexus_event_key: null, nexus_heads_up_min: null, ...opts.settings },
    assignments: async () => [
      ...[40, 41, 42].map((n) => ({ matchKey: key(n), station: "red1", scoutId: "a" })),
      ...[41, 42].map((n) => ({ matchKey: key(n), station: "blue2", scoutId: "b" })),
      ...[41].map((n) => ({ matchKey: key(n), station: "blue3", scoutId: "gone" })),
    ],
    members: async () => [
      { id: "a", via: "code" },
      { id: "b", via: "slack" },
    ],
    // insert … on conflict do nothing returning
    claim: async (rows) => {
      await Promise.resolve();
      const won = [];
      for (const r of rows) {
        if (sent.has(id(r))) continue;
        sent.set(id(r), { ...r });
        won.push({ scout_id: r.scout_id, match_key: r.match_key });
      }
      return won;
    },
    release: async (r) => void sent.delete(id(r)),
    markChannels: async (r, channels) => void (sent.get(id(r))!.channels = channels),
    deliver: async (alerts) =>
      alerts.map((a, i) => {
        delivered.push(`${a.scoutId}:${a.shiftKey}`);
        return opts.deliver?.(i) ?? { channels: ["push"], attempted: 1 };
      }),
  };
  return { deps, sent, delivered };
}

describe("dispatch", () => {
  it("sends each due shift once, however often it runs", async () => {
    const { deps, delivered, sent } = fakeDeps();
    const now = T0 - 10 * MIN; // Q40 starts in 10 min, Q41 in 18
    const first = await dispatch(raw(), { origin: "https://x.dev", now, deps });
    expect(first).toEqual({ planned: 1, sent: 1 });
    expect(delivered).toEqual([`a:${key(40)}`]);

    // The webhook repeats, polling runs, time passes: Q41 is due for b, a already heard.
    await dispatch(raw(), { origin: "https://x.dev", now, deps });
    const later = await dispatch(raw(T0 + 1), { origin: "https://x.dev", now: T0 - 2 * MIN, deps });
    expect(later.sent).toBe(1);
    expect(delivered).toEqual([`a:${key(40)}`, `b:${key(41)}`]);
    expect([...sent.values()].every((r) => r.channels?.[0] === "push")).toBe(true);
  });

  it("never double-sends when the webhook and polling run at the same moment", async () => {
    const { deps, delivered } = fakeDeps();
    const now = T0 - 2 * MIN;
    await Promise.all([
      dispatch(raw(), { origin: "o", now, deps }),
      dispatch(raw(), { origin: "o", now, deps }),
      dispatch(raw(), { origin: "o", now, deps }),
    ]);
    expect(delivered.sort()).toEqual([`a:${key(40)}`, `b:${key(41)}`]);
  });

  it("skips removed members", async () => {
    const { deps, delivered } = fakeDeps();
    await dispatch(raw(), { origin: "o", now: T0 - 2 * MIN, deps });
    expect(delivered.some((d) => d.startsWith("gone:"))).toBe(false);
  });

  it("forgets a claim when every channel failed, so the next run retries", async () => {
    let fail = true;
    const { deps, delivered, sent } = fakeDeps({ deliver: () => (fail ? { channels: [], attempted: 1 } : { channels: ["push"], attempted: 1 }) });
    await dispatch(raw(), { origin: "o", now: T0 - 10 * MIN, deps });
    expect(sent.size).toBe(0);
    fail = false;
    await dispatch(raw(), { origin: "o", now: T0 - 10 * MIN, deps });
    expect(delivered).toEqual([`a:${key(40)}`, `a:${key(40)}`]);
    expect(sent.size).toBe(1);
  });

  it("keeps the claim for a scout with no phone or Slack (the banner covers them)", async () => {
    const { deps, sent } = fakeDeps({ deliver: () => ({ channels: [], attempted: 0 }) });
    await dispatch(raw(), { origin: "o", now: T0 - 10 * MIN, deps });
    expect(sent.size).toBe(1);
  });

  it("does nothing with alerts off, no event, or another event's status", async () => {
    const off = fakeDeps({ settings: { nexus_alerts: false } });
    expect(await dispatch(raw(), { origin: "o", now: T0, deps: off.deps })).toMatchObject({ skipped: "alerts off" });
    const none = fakeDeps({ settings: null });
    expect(await dispatch(raw(), { origin: "o", now: T0, deps: none.deps })).toMatchObject({ skipped: "no event" });
    const other = fakeDeps();
    expect(await dispatch(raw(T0, "2027nywz"), { origin: "o", now: T0, deps: other.deps })).toMatchObject({
      skipped: "other event",
    });
    expect(off.delivered.length + none.delivered.length + other.delivered.length).toBe(0);
  });

  it("follows a Nexus key that differs from TBA's", async () => {
    const { deps, delivered } = fakeDeps({ settings: { nexus_event_key: "2027abcd" } });
    await dispatch(raw(T0, "2027abcd"), { origin: "o", now: T0 - 10 * MIN, deps });
    expect(delivered).toEqual([`a:${key(40)}`]);
  });
});

describe("alertConfig", () => {
  it("fills in defaults and clamps the heads-up time", () => {
    expect(alertConfig({ event_key: "2027MNBT", nexus_alerts: null, nexus_event_key: null, nexus_heads_up_min: null })).toEqual({
      on: true,
      nexusKey: "2027mnbt",
      tbaKey: "2027MNBT",
      headsUpMs: 15 * MIN,
    });
    expect(alertConfig({ event_key: "e", nexus_alerts: false, nexus_event_key: " ", nexus_heads_up_min: 999 })).toMatchObject({
      on: false,
      nexusKey: "e",
      headsUpMs: 120 * MIN,
    });
    expect(alertConfig(null)).toBeNull();
    expect(alertConfig({ event_key: null, nexus_alerts: true, nexus_event_key: null, nexus_heads_up_min: 5 })).toBeNull();
  });
});

describe("webhook token", () => {
  it("matches only the exact token", () => {
    expect(tokensMatch("abc123", "abc123")).toBe(true);
    expect(tokensMatch("abc124", "abc123")).toBe(false);
    expect(tokensMatch("abc", "abc123")).toBe(false);
    expect(tokensMatch(null, "abc123")).toBe(false);
    expect(tokensMatch("abc123", "")).toBe(false);
  });
});

describe("single-match webhooks", () => {
  it("fold into the stored status", () => {
    const stored = { eventKey: EV, dataAsOfTime: 1, nowQueuing: null, matches: [{ label: "Qualification 1", status: null }] };
    const merged = mergeMatch(stored, { eventKey: EV, dataAsOfTime: 2, match: { label: "Qualification 1", status: "Now queuing" } });
    expect(merged.matches).toHaveLength(1);
    expect(merged.nowQueuing).toBe("Qualification 1");
    expect(merged.dataAsOfTime).toBe(2);
  });
});

describe("cache", () => {
  it("shares one load per key for its lifetime", async () => {
    const cache = createCache<number>(15_000);
    let loads = 0;
    const load = async () => ++loads;
    const a = cache.get("k", load, 0);
    const b = cache.get("k", load, 10_000);
    expect(a.fresh).toBe(true);
    expect(b.fresh).toBe(false);
    expect(await b.value).toBe(1);
    expect(cache.get("k", load, 15_001).fresh).toBe(true);
    expect(loads).toBe(2);
  });
});
