import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, as, testDb } from "./test-db";

/** The Nexus migration: newest-status-wins, alert dedupe, and who can read what. */

const LEAD = "00000000-0000-4000-8000-000000000001";
const SCOUT = "00000000-0000-4000-8000-000000000002";
const STRANGER = "00000000-0000-4000-8000-000000000009";
const NOW = 1_780_000_000_000;

describe("nexus migration", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await testDb();
    await addMember(db, LEAD, "lead");
    await addMember(db, SCOUT, "scout");
    await db.query(
      "insert into public.settings (id, updated_at, event_key, event_name, updated_by) values ('team', $1, '2027mnbt', 'Twilight', $2)",
      [NOW, LEAD],
    );
  }, 30_000);

  afterAll(async () => {
    await db?.close();
  });

  const accept = (asOf: number, source: "poll" | "webhook") =>
    as(db, "service_role", async () => {
      const { rows } = await db.query<{ ok: boolean }>("select public.nexus_accept($1, $2, $3, $4) as ok", [
        "2027mnbt",
        asOf,
        JSON.stringify({ eventKey: "2027mnbt", dataAsOfTime: asOf, matches: [] }),
        source,
      ]);
      return rows[0].ok;
    });

  it("keeps the newest status and ignores repeats and older sends", async () => {
    expect(await accept(100, "poll")).toBe(true);
    expect(await accept(100, "webhook")).toBe(false);
    expect(await accept(50, "webhook")).toBe(false);
    expect(await accept(200, "webhook")).toBe(true);
    const { rows } = await db.query<{ data_as_of: string; webhook_at: string | null; source: string }>(
      "select data_as_of, webhook_at, source from public.nexus_state",
    );
    expect(Number(rows[0].data_as_of)).toBe(200);
    expect(rows[0].source).toBe("webhook");
    expect(rows[0].webhook_at).not.toBeNull();
  });

  it("notes when a webhook arrived even if its data was old", async () => {
    await db.exec("update public.nexus_state set webhook_at = 1");
    expect(await accept(150, "webhook")).toBe(false);
    const { rows } = await db.query<{ webhook_at: string }>("select webhook_at from public.nexus_state");
    expect(Number(rows[0].webhook_at)).toBeGreaterThan(1);
  });

  it("claims an alert once: insert … on conflict do nothing returning", async () => {
    const claim = () =>
      as(db, "service_role", () =>
        db.query(
          `insert into public.notifications_sent (event_key, scout_id, match_key, kind, sent_at)
           values ('2027mnbt', $1, '2027mnbt_qm43', 'shift', $2)
           on conflict (event_key, scout_id, match_key, kind) do nothing
           returning scout_id`,
          [SCOUT, NOW],
        ),
      );
    expect((await claim()).rows).toHaveLength(1);
    expect((await claim()).rows).toHaveLength(0);
  });

  it("lets members read sent alerts, and only the server write them", async () => {
    await as(db, SCOUT, async () => {
      const { rows } = await db.query("select * from public.notifications_sent");
      expect(rows).toHaveLength(1);
      await expect(
        db.query(
          "insert into public.notifications_sent (event_key, scout_id, match_key, kind, sent_at) values ('e', 'x', 'm', 'shift', 1)",
        ),
      ).rejects.toThrow(/permission denied/);
    });
    await as(db, STRANGER, async () => {
      expect((await db.query("select * from public.notifications_sent")).rows).toHaveLength(0);
    });
  });

  it("keeps push endpoints, Slack ids and the raw status away from phones", async () => {
    await as(db, "service_role", async () => {
      await db.query(
        "insert into public.push_subscriptions (endpoint, member_id, p256dh, auth, created_at, updated_at) values ('https://push.example/1', $1, 'k', 'a', 1, 1)",
        [SCOUT],
      );
      await db.query("insert into public.slack_users (member_id, slack_user_id, updated_at) values ($1, 'U123', 1)", [SCOUT]);
    });
    await as(db, SCOUT, async () => {
      for (const t of ["push_subscriptions", "slack_users", "nexus_state"]) {
        await expect(db.query(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
      }
      await expect(db.query("select public.nexus_accept('e', 1, '{}'::jsonb, 'poll')")).rejects.toThrow(/permission denied/);
    });
  });

  it("lets a head scout change the alert settings, and not a scout", async () => {
    await as(db, LEAD, async () => {
      const r = await db.query(
        "update public.settings set nexus_alerts = false, nexus_event_key = '2027abcd', nexus_heads_up_min = 20, updated_at = updated_at + 1 where id = 'team'",
      );
      expect(r.affectedRows).toBe(1);
    });
    await as(db, SCOUT, async () => {
      const r = await db.query("update public.settings set nexus_alerts = true, updated_at = updated_at + 1 where id = 'team'");
      expect(r.affectedRows).toBe(0);
    });
  });
});
