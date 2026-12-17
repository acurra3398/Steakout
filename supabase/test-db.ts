import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * An in-memory Postgres (PGlite) with every migration loaded, plus small stand-ins
 * for what Supabase provides. The same stubs as rls.test.ts, for tests that check
 * one migration's tables and functions.
 */

const MIGRATIONS = path.join(__dirname, "migrations");

const STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('test.uid', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
    name text, owner_id text, created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated, service_role;
  grant select, insert, update, delete on storage.objects, storage.buckets to authenticated;
  create publication supabase_realtime;
`;

export async function testDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(STUBS);
  const sql = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(path.join(MIGRATIONS, f), "utf8"))
    .join("\n");
  await db.exec(sql);
  return db;
}

/** Run fn as a signed-in user (the authenticated role with auth.uid() = uid), or as the server. */
export async function as<T>(db: PGlite, uid: string | "service_role", fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role");
  if (uid === "service_role") {
    await db.exec("set role service_role");
  } else {
    await db.query("select set_config('test.uid', $1, false)", [uid]);
    await db.exec("set role authenticated");
  }
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

export async function addMember(db: PGlite, id: string, role: "lead" | "scout", now = 1_780_000_000_000) {
  await db.query(
    "insert into public.members (id, updated_at, name, role, via, created_at) values ($1, $2, $3, $4, 'code', $2)",
    [id, now, role === "lead" ? "Lee" : "Sam", role],
  );
}
