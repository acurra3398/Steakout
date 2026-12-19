import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { db, saveLocal, setMeta } from "./db";
import { report } from "./stats/test-helpers";
import { syncNow, syncStore } from "./sync";

const mock = vi.hoisted(() => ({ client: {} as unknown }));
vi.mock("./supabase", () => ({ getSupabase: () => mock.client, isSupabaseConfigured: () => true }));

type Remote = { id: string; updated_at: number; synced_at: string };
function server(rows: Remote[] = [], stuck = false) {
  const channel = {
    on() {
      return this;
    },
    subscribe() {
      return this;
    },
  };
  const filters: string[] = [];
  const pushed: string[] = [];
  mock.client = {
    channel: () => channel,
    removeChannel: () => {},
    auth: { getSession: async () => ({ data: { session: {} } }) },
    from: (table: string) => ({
      async upsert(batch: Remote[]) {
        if (table === "settings") return { error: { code: "PGRST204", message: "Missing column" } };
        if (batch.some((r) => r.id === "blocked")) return { error: { code: "42501", message: "Denied" } };
        pushed.push(...batch.map((r) => r.id));
        return { error: null };
      },
      select() {
        return {
          data: table === "members" ? rows.slice(0, 1000) : [],
          gt() {
            return this;
          },
          order() {
            return this;
          },
          limit() {
            return this;
          },
          eq() {
            return this;
          },
          or(filter: string) {
            filters.push(filter);
            if (filters.length > 5) throw new Error("pagination loop");
            if (!stuck) this.data = rows.slice(1000);
            return this;
          },
        };
      },
    }),
  };
  return { filters, pushed };
}

beforeEach(async () => {
  vi.stubGlobal("navigator", { onLine: true });
  await Promise.all([db.settings.clear(), db.members.clear(), db.reports.clear(), db.meta.clear()]);
});
afterEach(() => vi.unstubAllGlobals());

it("retains denied records across retry and uploads the others despite a broken settings migration", async () => {
  const { pushed } = server();
  await saveLocal("settings", { id: "team", eventKey: "2026demo", skipTeams: [686] });
  for (const id of ["ok", "blocked"]) await saveLocal("reports", report({ id, team: 1, match: "qm1" }));
  await syncNow();
  expect(syncStore.get()).toMatchObject({ status: "error", pending: 2 });
  expect(syncStore.get().error).toContain("Permission denied");
  expect((await db.reports.get("blocked"))?.dirty).toBe(1);
  expect((await db.reports.get("ok"))?.dirty).toBe(0);
  await syncNow();
  expect(pushed).toEqual(["ok"]);
});

it("recovers a previously denied batch once", async () => {
  const { pushed } = server();
  await db.reports.put({ ...report({ id: "old", team: 1, match: "qm1" }), dirty: 0 });
  await setMeta("rejected", ["reports:old"]);
  await syncNow();
  await syncNow();
  expect(pushed).toEqual(["old"]);
});

const burst = () =>
  Array.from({ length: 1001 }, (_, i) => ({ id: "m" + String(i).padStart(4, "0"), updated_at: 1, synced_at: "2026-12-01T12:34:56Z" }));
it("advances through 1001 identical server timestamps and replays the overlap safely", async () => {
  const rows = burst();
  const { filters } = server(rows);
  await syncNow();
  expect(await db.members.count()).toBe(1001);
  expect(filters[0]).toContain('id.gt."m0999"');
  rows[1000].updated_at = 2;
  await syncNow();
  expect((await db.members.get("m1000"))?.updatedAt).toBe(2);
  expect(filters).toHaveLength(2);
  expect(syncStore.get().status).toBe("idle");
});
it("stops if a server repeats the same full page", async () => {
  const { filters } = server(burst(), true);
  await syncNow();
  expect(syncStore.get().error).toContain("stalled");
  expect(filters).toHaveLength(1);
});
