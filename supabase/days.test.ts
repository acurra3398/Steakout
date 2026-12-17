import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, as, testDb } from "./test-db";

/** Scouting days: the plan is head-scout-only, "Got it" is each person's own, sends dedupe. */

const LEAD = "00000000-0000-4000-8000-000000000001";
const SCOUT = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const STRANGER = "00000000-0000-4000-8000-000000000009";
const EV = "2027mnbt";
const DAY = "2027-03-06";
const NOW = 1_780_000_000_000;

describe("scouting days migration", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await testDb();
    await addMember(db, LEAD, "lead");
    await addMember(db, SCOUT, "scout");
    await addMember(db, OTHER, "scout");
  }, 30_000);

  afterAll(async () => {
    await db?.close();
  });

  const planRow = (memberId: string, role = "match") =>
    db.query(
      `insert into public.scouting_days (id, updated_at, event_key, day, member_id, role, note, set_by)
       values ($1, $2, $3, $4, $5, $6, null, $7)
       on conflict (id) do update set role = excluded.role, updated_at = excluded.updated_at`,
      [`${EV}:${DAY}:${memberId}`, NOW, EV, DAY, memberId, role, LEAD],
    );
  const ackRow = (memberId: string) =>
    db.query(
      `insert into public.scouting_day_acks (id, updated_at, event_key, day, member_id, role, seen_at)
       values ($1, $2, $3, $4, $5, 'match', $2)`,
      [`${EV}:${DAY}:${memberId}`, NOW, EV, DAY, memberId],
    );

  it("lets only a head scout write the plan", async () => {
    await as(db, LEAD, () => planRow(SCOUT));
    await as(db, SCOUT, async () => {
      await expect(planRow(OTHER)).rejects.toThrow(/row-level security/);
      const r = await db.query("update public.scouting_days set role = 'off', updated_at = updated_at + 1");
      expect(r.affectedRows).toBe(0);
      expect((await db.query("select * from public.scouting_days")).rows).toHaveLength(1);
    });
    await as(db, STRANGER, async () => {
      expect((await db.query("select * from public.scouting_days")).rows).toHaveLength(0);
    });
  });

  it("lets each member write only their own Got it", async () => {
    await as(db, SCOUT, async () => {
      await expect(ackRow(SCOUT)).resolves.toBeTruthy();
      await expect(ackRow(OTHER)).rejects.toThrow(/row-level security/);
    });
    await as(db, LEAD, async () => {
      await expect(ackRow(OTHER)).rejects.toThrow(/row-level security/);
      expect((await db.query("select * from public.scouting_day_acks")).rows).toHaveLength(1);
    });
  });

  it("tells a person again only when their message changed, or when forced", async () => {
    const claim = (signature: string, force = false) =>
      as(db, "service_role", async () => {
        const { rows } = await db.query<{ member_id: string }>("select member_id from public.claim_day_notices($1, $2)", [
          JSON.stringify([
            { event_key: EV, day: DAY, member_id: SCOUT, signature },
            { event_key: EV, day: DAY, member_id: OTHER, signature: "same" },
          ]),
          force,
        ]);
        return rows.map((r) => r.member_id).sort();
      });
    expect(await claim("match")).toEqual([SCOUT, OTHER].sort());
    expect(await claim("match")).toEqual([]);
    expect(await claim("off")).toEqual([SCOUT]);
    expect(await claim("match")).toEqual([SCOUT]); // back to match after off: they were last told off
    expect(await claim("match", true)).toEqual([SCOUT, OTHER].sort());
  });

  it("keeps day_notices and the claim function away from phones", async () => {
    await as(db, LEAD, async () => {
      await expect(db.query("select * from public.day_notices")).rejects.toThrow(/permission denied/);
      await expect(db.query("select public.claim_day_notices('[]'::jsonb, true)")).rejects.toThrow(/permission denied/);
    });
  });
});
