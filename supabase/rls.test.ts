import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SYNCED } from "@/lib/model";

/**
 * Loads the real migration into an in-memory Postgres (PGlite) with small stand-ins
 * for what Supabase provides (auth.uid(), roles, storage, the Realtime publication),
 * then acts as different people to check the row-level security rules.
 * Runs offline: no Supabase project needed.
 */

// Every migration, in file-name order, the way they're run on the real database.
const MIGRATIONS = path.join(__dirname, "migrations");
const MIGRATION = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(MIGRATIONS, f), "utf8"))
  .join("\n");

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  -- auth.uid() reads the signed-in user from a setting the tests switch.
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('test.uid', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  -- Just enough of Supabase Storage for the bucket and its policies.
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner_id text,
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated, service_role;
  grant select, insert, update, delete on storage.objects, storage.buckets to authenticated;

  create publication supabase_realtime;
`;

async function freshDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  await db.exec(MIGRATION);
  return db;
}

const LEAD = "00000000-0000-4000-8000-000000000001";
const SCOUT = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const STRANGER = "00000000-0000-4000-8000-000000000009";
const EVENT = "2026txhou";
const NOW = 1_780_000_000_000;

type Row = Record<string, unknown>;
let seq = 0;
const id = (prefix: string) => `${prefix}-${++seq}`;

const rows = {
  reports: (o: Row = {}): Row => ({
    id: id("report"),
    updated_at: NOW,
    event_key: EVENT,
    match_key: `${EVENT}_qm1`,
    team: 686,
    station: "red1",
    scout_id: SCOUT,
    scout_name: "Sam",
    device_id: "phone-1",
    game: "rebuilt2026",
    started_at: NOW,
    taps: JSON.stringify([{ t: 12, c: "F5" }]),
    fields: JSON.stringify({ start: "left" }),
    no_show: false,
    created_at: NOW,
    submitted_at: NOW,
    ...o,
  }),
  corrections: (o: Row = {}): Row => ({
    id: id("correction"),
    updated_at: NOW,
    event_key: EVENT,
    target_id: "report-x",
    kind: "discard",
    value: null,
    note: null,
    by_id: LEAD,
    by_name: "Lee",
    created_at: NOW,
    ...o,
  }),
  pit_reports: (o: Row = {}): Row => ({
    id: id("pit"),
    updated_at: NOW,
    event_key: EVENT,
    team: 254,
    scout_id: SCOUT,
    scout_name: "Sam",
    fields: JSON.stringify({ drivetrain: "swerve" }),
    created_at: NOW,
    ...o,
  }),
  photos: (o: Row = {}): Row => ({
    id: id("photo"),
    updated_at: NOW,
    event_key: EVENT,
    team: 254,
    path: null,
    scout_id: SCOUT,
    scout_name: "Sam",
    caption: null,
    created_at: NOW,
    ...o,
  }),
  notes: (o: Row = {}): Row => ({
    id: id("note"),
    updated_at: NOW,
    event_key: EVENT,
    kind: "team",
    team: 254,
    match_key: null,
    report_id: null,
    body: "Fast intake",
    author_id: SCOUT,
    author_name: "Sam",
    resolved_at: null,
    created_at: NOW,
    ...o,
  }),
  assignments: (o: Row = {}): Row => ({
    id: id("assignment"),
    updated_at: NOW,
    event_key: EVENT,
    match_key: `${EVENT}_qm2`,
    station: "blue2",
    scout_id: SCOUT,
    set_by: LEAD,
    ...o,
  }),
  prescout_assignments: (o: Row = {}): Row => ({
    id: id("prescout"),
    updated_at: NOW,
    event_key: EVENT,
    scout_id: SCOUT,
    team: 1678,
    match_key: null,
    ...o,
  }),
  checkins: (o: Row = {}): Row => ({
    id: id("checkin"),
    updated_at: NOW,
    event_key: EVENT,
    scout_id: SCOUT,
    present: true,
    ...o,
  }),
  match_videos: (o: Row = {}): Row => ({
    id: id("video"),
    updated_at: NOW,
    event_key: EVENT,
    match_key: `${EVENT}_qm1`,
    video_id: "dQw4w9WgXcQ",
    start_seconds: 12.5,
    source: "manual",
    set_by: LEAD,
    ...o,
  }),
  pick_entries: (o: Row = {}): Row => ({
    id: id("pick"),
    updated_at: NOW,
    event_key: EVENT,
    team: 971,
    rank: "a0",
    dnp: false,
    picked: false,
    updated_by: LEAD,
    ...o,
  }),
  settings: (o: Row = {}): Row => ({
    id: id("settings"),
    updated_at: NOW,
    event_key: EVENT,
    event_name: "Houston",
    updated_by: LEAD,
    ...o,
  }),
  members: (o: Row = {}): Row => ({
    id: id("member"),
    updated_at: NOW,
    name: "Someone",
    role: "scout",
    via: "code",
    avatar_url: null,
    removed_at: null,
    created_at: NOW,
    ...o,
  }),
};
type Table = keyof typeof rows;

function insertSql(table: string, row: Row, upsert: boolean) {
  const cols = Object.keys(row);
  let sql = `insert into public.${table} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`;
  if (upsert) {
    const set = cols.filter((c) => c !== "id").map((c) => `${c} = excluded.${c}`);
    sql += ` on conflict (id) do update set ${set.join(", ")}`;
  }
  return { sql, params: cols.map((c) => row[c]) };
}

describe("row-level security", () => {
  let db: PGlite;

  /** Run fn as a signed-in user (the authenticated role with auth.uid() = uid). */
  async function as<T>(uid: string, fn: () => Promise<T>): Promise<T> {
    await db.exec("reset role");
    await db.query("select set_config('test.uid', $1, false)", [uid]);
    await db.exec("set role authenticated");
    try {
      return await fn();
    } finally {
      await db.exec("reset role");
    }
  }

  const insert = (table: string, row: Row) => {
    const { sql, params } = insertSql(table, row, false);
    return db.query(sql, params);
  };
  /** What supabase-js upsert({ onConflict: 'id' }) sends. */
  const upsert = (table: string, row: Row) => {
    const { sql, params } = insertSql(table, row, true);
    return db.query(sql, params);
  };
  const count = async (table: string) =>
    Number((await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0].n);
  const one = async <T = Row>(table: string, rowId: string) =>
    (await db.query<T>(`select * from public.${table} where id = $1`, [rowId])).rows[0];

  beforeAll(async () => {
    db = await freshDb();
    // The server (secret key) adds the members. Running as postgres here.
    await insert("members", rows.members({ id: LEAD, name: "Lee", role: "lead", via: "slack" }));
    await insert("members", rows.members({ id: SCOUT, name: "Sam" }));
    await insert("members", rows.members({ id: OTHER, name: "Ola" }));
    // One row in every synced table, so "reads nothing" means something.
    for (const table of Object.keys(rows) as Table[]) {
      if (table !== "members") await insert(table, rows[table]());
    }
  }, 30_000);

  afterAll(async () => {
    await db?.close();
  });

  it("has one table per synced model, with the model's fields in snake_case", async () => {
    for (const { remote, schema } of Object.values(SYNCED)) {
      const { rows: cols } = await db.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1",
        [remote],
      );
      const expected = Object.keys(schema.shape).map((k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
      expect(cols.map((c) => c.column_name).sort(), remote).toEqual([...expected, "synced_at"].sort());
    }
  });

  it("a signed-in non-member reads nothing and writes nothing", async () => {
    await as(STRANGER, async () => {
      for (const table of Object.keys(rows)) expect(await count(table), table).toBe(0);
      await expect(insert("reports", rows.reports({ scout_id: STRANGER }))).rejects.toThrow(/row-level security/);
      await expect(insert("pick_entries", rows.pick_entries())).rejects.toThrow(/row-level security/);
      await expect(insert("notes", rows.notes({ author_id: STRANGER }))).rejects.toThrow(/row-level security/);
      await expect(insert("checkins", rows.checkins({ scout_id: STRANGER }))).rejects.toThrow(/row-level security/);
      const updated = await db.query("update public.pick_entries set picked = true, updated_at = updated_at + 1");
      expect(updated.affectedRows).toBe(0);
    });
  });

  it("a member can read every synced table", async () => {
    await as(SCOUT, async () => {
      for (const table of Object.keys(rows)) expect(await count(table), table).toBeGreaterThan(0);
      expect(await count("members")).toBe(3);
    });
  });

  it("a scout can upload their own report but not another scout's", async () => {
    await as(SCOUT, async () => {
      await expect(insert("reports", rows.reports({ scout_id: SCOUT }))).resolves.toBeTruthy();
      await expect(insert("reports", rows.reports({ scout_id: OTHER }))).rejects.toThrow(/row-level security/);
    });
  });

  it("a scout can't take over another scout's report by upserting it", async () => {
    const theirs = rows.reports({ scout_id: OTHER });
    await as(OTHER, () => insert("reports", theirs));
    await as(SCOUT, async () => {
      await expect(upsert("reports", { ...theirs, scout_id: SCOUT, updated_at: NOW + 5 })).rejects.toThrow(
        /row-level security/,
      );
    });
  });

  it("a head scout can upload any scout's report (from scanned QR codes)", async () => {
    await as(LEAD, async () => {
      await expect(insert("reports", rows.reports({ scout_id: SCOUT }))).resolves.toBeTruthy();
      await expect(insert("reports", rows.reports({ scout_id: OTHER }))).resolves.toBeTruthy();
    });
  });

  it("scouts can't write corrections, assignments, pre-scouting, videos or settings; leads can", async () => {
    const leadOnly = ["corrections", "assignments", "prescout_assignments", "match_videos", "settings"] as const;
    await as(SCOUT, async () => {
      for (const table of leadOnly) {
        await expect(insert(table, rows[table]()), table).rejects.toThrow(/row-level security/);
      }
      const updated = await db.query("update public.corrections set note = 'nope', updated_at = updated_at + 1");
      expect(updated.affectedRows).toBe(0);
    });
    await as(LEAD, async () => {
      for (const table of leadOnly) await expect(insert(table, rows[table]()), table).resolves.toBeTruthy();
    });
  });

  it("pit reports, photos and notes: your own, or anyone's if you're a lead", async () => {
    const theirNote = rows.notes({ author_id: OTHER, author_name: "Ola" });
    await as(OTHER, () => insert("notes", theirNote));

    await as(SCOUT, async () => {
      await expect(insert("pit_reports", rows.pit_reports({ scout_id: SCOUT }))).resolves.toBeTruthy();
      await expect(insert("photos", rows.photos({ scout_id: SCOUT }))).resolves.toBeTruthy();
      await expect(insert("notes", rows.notes({ author_id: SCOUT }))).resolves.toBeTruthy();
      await expect(insert("pit_reports", rows.pit_reports({ scout_id: OTHER }))).rejects.toThrow(/row-level security/);
      await expect(insert("photos", rows.photos({ scout_id: OTHER }))).rejects.toThrow(/row-level security/);
      await expect(insert("notes", rows.notes({ author_id: OTHER }))).rejects.toThrow(/row-level security/);
      // Editing someone else's note finds nothing to edit.
      const res = await db.query("update public.notes set body = 'changed' where id = $1", [theirNote.id]);
      expect(res.affectedRows).toBe(0);
    });

    await as(LEAD, async () => {
      const res = await db.query("update public.notes set resolved_at = $2, updated_at = $2 where id = $1", [
        theirNote.id,
        NOW + 10,
      ]);
      expect(res.affectedRows).toBe(1);
      await expect(insert("photos", rows.photos({ scout_id: OTHER }))).resolves.toBeTruthy();
    });
    expect((await one<{ body: string }>("notes", theirNote.id as string)).body).toBe("Fast intake");
  });

  it("checkins: scouts check themselves in, leads check in anyone", async () => {
    await as(SCOUT, async () => {
      await expect(insert("checkins", rows.checkins({ scout_id: SCOUT }))).resolves.toBeTruthy();
      await expect(insert("checkins", rows.checkins({ scout_id: OTHER }))).rejects.toThrow(/row-level security/);
    });
    await as(LEAD, async () => {
      await expect(insert("checkins", rows.checkins({ scout_id: OTHER }))).resolves.toBeTruthy();
    });
  });

  it("any member can update the shared pick list", async () => {
    const pick = rows.pick_entries({ updated_by: LEAD });
    await as(LEAD, () => insert("pick_entries", pick));
    await as(SCOUT, () => upsert("pick_entries", { ...pick, picked: true, updated_by: SCOUT, updated_at: NOW + 1 }));
    const saved = await one<{ picked: boolean; updated_by: string }>("pick_entries", pick.id as string);
    expect(saved.picked).toBe(true);
    expect(saved.updated_by).toBe(SCOUT);
  });

  it("an older updated_at doesn't overwrite a newer row", async () => {
    const pick = rows.pick_entries({ updated_at: 2000, rank: "a1" });
    await as(SCOUT, async () => {
      await insert("pick_entries", pick);
      // Older: ignored, no error.
      await upsert("pick_entries", { ...pick, updated_at: 1000, rank: "zz" });
      expect((await one<{ rank: string }>("pick_entries", pick.id as string)).rank).toBe("a1");
      // Equal: the same write synced twice. Fine.
      await expect(upsert("pick_entries", { ...pick })).resolves.toBeTruthy();
      // Newer: wins.
      await upsert("pick_entries", { ...pick, updated_at: 3000, rank: "b0" });
      const saved = await one<{ rank: string; updated_at: number }>("pick_entries", pick.id as string);
      expect(saved.rank).toBe("b0");
      expect(Number(saved.updated_at)).toBe(3000);
    });
  });

  it("synced_at is server time and changes on every update", async () => {
    const pick = rows.pick_entries();
    await as(SCOUT, () => insert("pick_entries", { ...pick, synced_at: "2000-01-01T00:00:00Z" }));
    const first = (await one<{ synced_at: Date }>("pick_entries", pick.id as string)).synced_at;
    expect(new Date(first).getUTCFullYear()).toBeGreaterThan(2000);

    await new Promise((r) => setTimeout(r, 20));
    await as(SCOUT, () => upsert("pick_entries", { ...pick, dnp: true, updated_at: NOW + 1 }));
    const second = (await one<{ synced_at: Date }>("pick_entries", pick.id as string)).synced_at;
    expect(new Date(second).getTime()).toBeGreaterThan(new Date(first).getTime());
  });

  it("DELETE is denied, even for a head scout", async () => {
    const before = await count("reports");
    await as(LEAD, async () => {
      await expect(db.query("delete from public.reports")).rejects.toThrow(/permission denied/);
      await expect(db.query("delete from public.pick_entries")).rejects.toThrow(/permission denied/);
    });
    expect(await count("reports")).toBe(before);
  });

  it("the app can't write members, even as a head scout", async () => {
    await as(LEAD, async () => {
      await expect(insert("members", rows.members({ id: STRANGER }))).rejects.toThrow(/permission denied/);
      await expect(db.query("update public.members set role = 'lead' where id = $1", [SCOUT])).rejects.toThrow(
        /permission denied/,
      );
    });
    await as(STRANGER, async () => {
      await expect(insert("members", rows.members({ id: STRANGER, role: "lead" }))).rejects.toThrow(
        /permission denied/,
      );
    });
  });

  it("nobody in the app can read or write team_secrets", async () => {
    await db.query(
      "insert into public.team_secrets (team_code_hash, team_code_salt, updated_at) values ('h', 's', 1) on conflict (id) do nothing",
    );
    for (const uid of [LEAD, SCOUT, STRANGER]) {
      await as(uid, async () => {
        await expect(db.query("select * from public.team_secrets")).rejects.toThrow(/permission denied/);
        await expect(db.query("update public.team_secrets set team_code_hash = 'x'")).rejects.toThrow(
          /permission denied/,
        );
      });
    }
    await expect(
      db.query("insert into public.team_secrets (id, team_code_hash, team_code_salt, updated_at) values (false, 'a', 'b', 1)"),
    ).rejects.toThrow(/check constraint/);
  });

  it("the app can't call the server-only member functions", async () => {
    await as(LEAD, async () => {
      await expect(db.query("select public.join_member($1, 'Me', 'code')", [STRANGER])).rejects.toThrow(
        /permission denied/,
      );
      await expect(db.query("select public.update_member($1, 'lead')", [SCOUT])).rejects.toThrow(/permission denied/);
    });
  });

  it("photos bucket: members read and upload, others can't", async () => {
    const bucket = (await db.query<{ public: boolean }>("select public from storage.buckets where id = 'photos'"))
      .rows[0];
    expect(bucket.public).toBe(false);

    const upload = (name: string, owner: string, bucketId = "photos") =>
      db.query("insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)", [bucketId, name, owner]);

    await as(SCOUT, async () => {
      await expect(upload(`${EVENT}/254/a.jpg`, SCOUT)).resolves.toBeTruthy();
      expect((await db.query("select * from storage.objects")).rows.length).toBe(1);
    });
    await as(LEAD, async () => {
      // Can see it, but can't overwrite someone else's upload.
      expect((await db.query("select * from storage.objects")).rows.length).toBe(1);
      const res = await db.query("update storage.objects set name = 'x' where owner_id = $1", [SCOUT]);
      expect(res.affectedRows).toBe(0);
    });
    await as(STRANGER, async () => {
      expect((await db.query("select * from storage.objects")).rows.length).toBe(0);
      await expect(upload(`${EVENT}/254/b.jpg`, STRANGER)).rejects.toThrow(/row-level security/);
    });
  });

  it("Realtime publishes the live tables with full replica identity", async () => {
    const live = [
      "pick_entries",
      "notes",
      "assignments",
      "checkins",
      "settings",
      "match_videos",
      "reports",
      "corrections",
      "members",
      // 20261217001000_scouting_days.sql
      "scouting_days",
      "scouting_day_acks",
    ];
    const published = await db.query<{ tablename: string }>(
      "select tablename from pg_publication_tables where pubname = 'supabase_realtime'",
    );
    expect(published.rows.map((r) => r.tablename).sort()).toEqual([...live].sort());
    const identity = await db.query<{ relname: string; relreplident: string }>(
      "select relname, relreplident from pg_class where relnamespace = 'public'::regnamespace and relname = any($1)",
      [live],
    );
    for (const r of identity.rows) expect(r.relreplident, r.relname).toBe("f");
  });

  // Last: it changes OTHER for good.
  it("a removed member loses access", async () => {
    await db.query("update public.members set removed_at = $2, updated_at = $2 where id = $1", [OTHER, NOW + 100]);
    await as(OTHER, async () => {
      expect(await count("reports")).toBe(0);
      expect(await count("members")).toBe(0);
      await expect(insert("reports", rows.reports({ scout_id: OTHER }))).rejects.toThrow(/row-level security/);
      await expect(insert("pick_entries", rows.pick_entries())).rejects.toThrow(/row-level security/);
      const res = await db.query("update public.notes set body = 'still here' where author_id = $1", [OTHER]);
      expect(res.affectedRows).toBe(0);
    });
  });
});

describe("server member functions", () => {
  let db: PGlite;
  type M = { id: string; role: string; name: string; via: string; removed_at: number | null; updated_at: number };
  const join = async (memberId: string, name: string, via = "code") =>
    (await db.query<M>("select * from public.join_member($1, $2, $3)", [memberId, name, via])).rows[0];
  const update = (memberId: string, role: string | null, removed: boolean | null) =>
    db.query<M>("select * from public.update_member($1, $2, $3)", [memberId, role, removed]);

  beforeAll(async () => {
    db = await freshDb();
  }, 30_000);

  afterAll(async () => {
    await db?.close();
  });

  it("makes the first person to join head scout, and everyone after a scout", async () => {
    expect((await join(LEAD, "Lee", "slack")).role).toBe("lead");
    expect((await join(SCOUT, "Sam")).role).toBe("scout");
  });

  it("joining again keeps the role and updates the name", async () => {
    const before = await join(LEAD, "Lee");
    const again = await join(LEAD, "Lee R");
    expect(again.role).toBe("lead");
    expect(again.name).toBe("Lee R");
    expect(again.via).toBe("slack");
    expect(Number(again.updated_at)).toBeGreaterThan(Number(before.updated_at));
  });

  it("the last head scout can't demote or remove themselves", async () => {
    await expect(update(LEAD, "scout", null)).rejects.toThrow(/last_lead/);
    await expect(update(LEAD, null, true)).rejects.toThrow(/last_lead/);
    const lead = (await db.query<M>("select * from public.members where id = $1", [LEAD])).rows[0];
    expect(lead.role).toBe("lead");
    expect(lead.removed_at).toBeNull();
  });

  it("with a second head scout, the first can step down", async () => {
    expect((await update(SCOUT, "lead", null)).rows[0].role).toBe("lead");
    expect((await update(LEAD, "scout", null)).rows[0].role).toBe("scout");
  });

  it("a removed member stays removed when they join again", async () => {
    await join(OTHER, "Ola");
    const removed = (await update(OTHER, null, true)).rows[0];
    expect(removed.removed_at).not.toBeNull();
    expect((await join(OTHER, "Ola again")).removed_at).not.toBeNull();
    // Added back by a head scout.
    expect((await update(OTHER, null, false)).rows[0].removed_at).toBeNull();
  });

  it("reports a member that doesn't exist", async () => {
    await expect(update(STRANGER, "lead", null)).rejects.toThrow(/member_not_found/);
  });
});
