import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, as, testDb } from "./test-db";

/** Members can paste a match video when there is none, but never replace one. */

const LEAD = "00000000-0000-4000-8000-000000000001";
const SCOUT = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const STRANGER = "00000000-0000-4000-8000-000000000009";
const EVENT = "2026txhou";
const NOW = 1_780_000_000_000;

describe("receipts videos migration", () => {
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

  // The same upsert sync.ts sends.
  const push = (uid: string, match: string, o: { setBy?: string | null; source?: string; videoId?: string; at?: number } = {}) =>
    as(db, uid, () =>
      db.query(
        `insert into public.match_videos (id, updated_at, deleted_at, event_key, match_key, video_id, start_seconds, source, set_by)
         values ($1, $2, null, $3, $1, $4, 12, $5, $6)
         on conflict (id) do update set updated_at = excluded.updated_at, video_id = excluded.video_id,
           source = excluded.source, set_by = excluded.set_by`,
        [`${EVENT}_${match}`, o.at ?? NOW, EVENT, o.videoId ?? "abcdefghijk", o.source ?? "manual", o.setBy === undefined ? uid : o.setBy],
      ),
    );
  const videoOf = async (match: string) =>
    (await db.query<{ video_id: string; set_by: string }>("select video_id, set_by from public.match_videos where id = $1", [`${EVENT}_${match}`])).rows[0];

  it("lets a scout add a manual video as themselves", async () => {
    await push(SCOUT, "qm1");
    expect((await videoOf("qm1")).set_by).toBe(SCOUT);
  });

  it("lets the scout fix their own link", async () => {
    await push(SCOUT, "qm1", { videoId: "bbbbbbbbbbb", at: NOW + 1 });
    expect((await videoOf("qm1")).video_id).toBe("bbbbbbbbbbb");
  });

  it("stops another scout from replacing it", async () => {
    await expect(push(OTHER, "qm1", { videoId: "ccccccccccc", at: NOW + 2 })).rejects.toThrow();
    expect((await videoOf("qm1")).video_id).toBe("bbbbbbbbbbb");
  });

  it("stops a scout from replacing a video a lead set", async () => {
    await push(LEAD, "qm2");
    await expect(push(SCOUT, "qm2", { videoId: "ddddddddddd", at: NOW + 1 })).rejects.toThrow();
  });

  it("still lets a lead replace a scout's video", async () => {
    await push(LEAD, "qm1", { videoId: "eeeeeeeeeee", at: NOW + 3 });
    expect((await videoOf("qm1")).set_by).toBe(LEAD);
  });

  it("refuses rows posing as someone else, as TBA, or from strangers", async () => {
    await expect(push(SCOUT, "qm3", { setBy: LEAD })).rejects.toThrow();
    await expect(push(SCOUT, "qm4", { source: "tba" })).rejects.toThrow();
    await expect(push(STRANGER, "qm5")).rejects.toThrow();
  });
});
