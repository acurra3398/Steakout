"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { db, getMeta, mergeRemote, saveLocal, setMeta } from "./db";
import { READ_ONLY, SYNCED, type SyncedTable } from "./model";
import { getSupabase, isSupabaseConfigured } from "./supabase";

/**
 * Sync between this device (Dexie) and Supabase.
 *
 * Push: every record with dirty = 1 is upserted by id. The database ignores a
 * write older than what it has (last write wins), so pushing twice is safe.
 * Pull: rows whose server-side synced_at is newer than our cursor, merged with
 * mergeRemote (newer updatedAt wins). Realtime: the same merge, as it happens.
 * QR imports land in Dexie as dirty records and ride the same push.
 */

export type SyncStatus = "idle" | "syncing" | "offline" | "signed-out" | "unconfigured" | "error";

export interface SyncState {
  status: SyncStatus;
  lastSyncedAt: number | null;
  pending: number;
  live: boolean;
  error: string | null;
}

const EVENT_TABLES: SyncedTable[] = [
  "reports",
  "corrections",
  "pit",
  "photos",
  "notes",
  "assignments",
  "prescout",
  "checkins",
  "videos",
  "picks",
];
const GLOBAL_TABLES: SyncedTable[] = ["members", "settings"];
const PUSH_TABLES = [...GLOBAL_TABLES, ...EVENT_TABLES].filter((t) => !READ_ONLY.includes(t));

/* ---------- state store for React (useSyncExternalStore) ---------- */

let state: SyncState = { status: "idle", lastSyncedAt: null, pending: 0, live: false, error: null };
const listeners = new Set<() => void>();
function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export const syncStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => state,
};

/* ---------- row mapping ---------- */

const snake = (k: string) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** Local record -> database row. Only top-level keys change; jsonb contents stay as they are. */
export function toRemote(record: Record<string, unknown>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (k === "dirty") continue;
    row[snake(k)] = v === undefined ? null : v;
  }
  return row;
}

/** Database row -> local record. */
export function toLocal(row: Record<string, unknown>): Record<string, unknown> & { id: string; updatedAt: number } {
  const record: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "synced_at") continue;
    // bigint columns can arrive as strings; ms timestamps fit in a JS number.
    record[camel(k)] = typeof v === "string" && /_at$/.test(k) && /^\d+$/.test(v) ? Number(v) : v;
  }
  return record as Record<string, unknown> & { id: string; updatedAt: number };
}

/* ---------- saving ---------- */

/** Save a change made on this device and sync it soon. Use this from the UI. */
export async function save(table: SyncedTable, record: Record<string, unknown> & { id: string }) {
  await saveLocal(table, record);
  await refreshPending();
  requestSync();
}

export async function refreshPending() {
  let pending = 0;
  for (const t of PUSH_TABLES) pending += await db.table_(t).where("dirty").equals(1).count();
  pending += await db.photoBlobs.count();
  set({ pending });
}

/* ---------- push ---------- */

async function pushPhotos() {
  const sb = getSupabase();
  let failed: Error | null = null;
  for (const blob of await db.photoBlobs.toArray()) {
    const photo = await db.photos.get(blob.id);
    // Gone, deleted before it uploaded, or already uploaded: nothing to send.
    if (!photo || photo.deletedAt || photo.path) {
      await db.photoBlobs.delete(blob.id);
      continue;
    }
    const path = `${photo.eventKey}/${photo.team}/${photo.id}.jpg`;
    const { error } = await sb.storage.from("photos").upload(path, blob.blob, { contentType: "image/jpeg", upsert: true });
    if (error) {
      // Keep going: one stuck photo shouldn't hold back the others.
      failed ??= new Error(`Photo upload failed: ${error.message}`);
      continue;
    }
    // Read it again: a caption or delete may have landed during the upload.
    const now = (await db.photos.get(blob.id)) ?? photo;
    await saveLocal("photos", { ...now, path });
    await db.photoBlobs.delete(blob.id);
  }
  if (failed) throw failed;
}

// Older clients cleared dirty even when a whole batch was denied. Recover the
// retained IDs once, before reporting how many submissions are outstanding.
async function recoverRejected() {
  const rejected = await getMeta<string[]>("rejected");
  if (!rejected?.length) return;
  for (const key of rejected) {
    const table = key.slice(0, key.indexOf(":")) as SyncedTable;
    if (!PUSH_TABLES.includes(table)) continue;
    const id = key.slice(table.length + 1);
    const row = await db.table_(table).get(id);
    if (row && (table !== "reports" || row.submittedAt != null)) await db.table_(table).update(id, { dirty: 1 });
  }
  await setMeta("rejected", []);
}

/**
 * Push one table's unsent rows right now, without waiting for the loop's debounce,
 * a pull that's already running, or photo uploads. For changes people watch live
 * (the pick list). Safe next to the loop: upserts by id are idempotent, and a row is
 * only marked sent if it didn't change meanwhile. Does nothing when it can't push
 * (offline, signed out); the loop tries again and reports errors.
 */
export async function pushNow(table: SyncedTable): Promise<void> {
  if (READ_ONLY.includes(table) || !isSupabaseConfigured()) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  try {
    const { data } = await getSupabase().auth.getSession();
    if (!data.session) return;
    await pushTable(table);
    await refreshPending();
  } catch {
    // Left dirty; the next sync retries it.
  }
}

async function pushTable(table: SyncedTable) {
  const sb = getSupabase();
  const t = db.table_(table);
  const dirty = await t.where("dirty").equals(1).toArray();
  let denied = 0;
  async function upload(batch: typeof dirty): Promise<void> {
    const { error } = await sb.from(SYNCED[table].remote).upsert(batch.map(toRemote), { onConflict: "id" });
    if (error) {
      if (error.code !== "42501") throw new Error("Couldn’t upload " + table + " — " + error.message);
      if (batch.length === 1) {
        denied++;
        return;
      }
      const mid = Math.floor(batch.length / 2);
      await upload(batch.slice(0, mid));
      await upload(batch.slice(mid));
      return;
    }
    await db.transaction("rw", t, async () => {
      for (const row of batch) {
        const now = await t.get(row.id);
        if (now && now.updatedAt === row.updatedAt) await t.update(row.id, { dirty: 0 });
      }
    });
  }
  for (let i = 0; i < dirty.length; i += 200) await upload(dirty.slice(i, i + 200));
  if (denied)
    throw new Error("Permission denied for " + denied + " uploads to " + table + ". Saved here. Check the account or use QR for reports.");
}

/* ---------- pull ---------- */

const OVERLAP_MS = 15_000;

async function pullTable(table: SyncedTable, eventKey: string | null) {
  const sb = getSupabase();
  const cursorKey = `cursor:${table}:${eventKey ?? "*"}`;
  let cursor = (await getMeta<string>(cursorKey)) ?? "1970-01-01T00:00:00Z";
  const since = new Date(new Date(cursor).getTime() - OVERLAP_MS).toISOString();
  let after: { time: string; id: string } | undefined;
  for (;;) {
    let q = sb.from(SYNCED[table].remote).select("*").gt("synced_at", since).order("synced_at").order("id").limit(1000);
    if (after) {
      const { time, id } = after;
      q = q.or("synced_at.gt." + time + ",and(synced_at.eq." + time + ",id.gt." + JSON.stringify(id) + ")");
    }
    if (eventKey) q = q.eq("event_key", eventKey);
    const { data, error } = await q;
    if (error) throw new Error(`Couldn't download ${table}: ${error.message}`);
    for (const row of data ?? []) await mergeRemote(table, toLocal(row));
    const last = data?.at(-1)?.synced_at as string | undefined;
    if (last && last > cursor) {
      cursor = last;
      await setMeta(cursorKey, cursor);
    }
    if (!data || data.length < 1000) break;
    const id = String(data.at(-1)!.id);
    if (!last || (after && last === after.time && id === after.id)) throw new Error("Sync stalled while downloading " + table);
    after = { time: last, id };
  }
}

async function currentEventKey(): Promise<string | null> {
  return (await db.settings.get("team"))?.eventKey ?? null;
}

/* ---------- realtime ---------- */

let channel: RealtimeChannel | null = null;
let channelEvent: string | null | undefined;

function subscribe(eventKey: string | null) {
  if (channel && channelEvent === eventKey) return;
  const sb = getSupabase();
  if (channel) void sb.removeChannel(channel);
  channelEvent = eventKey;
  let ch = sb.channel(`sync:${eventKey ?? "none"}`);
  const local = Object.fromEntries(Object.entries(SYNCED).map(([k, v]) => [v.remote, k as SyncedTable]));
  const onChange = (payload: { table: string; new: Record<string, unknown> }) => {
    const table = local[payload.table];
    if (table && payload.new && "id" in payload.new) void mergeRemote(table, toLocal(payload.new));
  };
  for (const t of GLOBAL_TABLES) {
    ch = ch.on("postgres_changes", { event: "*", schema: "public", table: SYNCED[t].remote }, onChange);
  }
  if (eventKey) {
    for (const t of EVENT_TABLES) {
      ch = ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: SYNCED[t].remote, filter: `event_key=eq.${eventKey}` },
        onChange,
      );
    }
  }
  channel = ch.subscribe((status) => set({ live: status === "SUBSCRIBED" }));
}

/* ---------- the loop ---------- */

let running: Promise<void> | null = null;
let again = false;

export async function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      await recoverRejected();
      await refreshPending();
      if (!isSupabaseConfigured()) return set({ status: "unconfigured" });
      if (typeof navigator !== "undefined" && !navigator.onLine) return set({ status: "offline", live: false });
      const { data } = await getSupabase().auth.getSession();
      if (!data.session) return set({ status: "signed-out", live: false });
      set({ status: "syncing", error: null });
      // Independent tables continue even when a migration or one account is missing.
      const failures: string[] = [];
      const attempt = async (task: Promise<void>) => {
        try {
          await task;
        } catch (e) {
          failures.push(e instanceof Error ? e.message : String(e));
        }
      };
      await attempt(pushPhotos());
      for (const t of PUSH_TABLES) await attempt(pushTable(t));
      for (const t of GLOBAL_TABLES) await attempt(pullTable(t, null));
      const eventKey = await currentEventKey();
      if (eventKey) for (const t of EVENT_TABLES) await attempt(pullTable(t, eventKey));
      subscribe(eventKey);
      await refreshPending();
      if (failures.length) throw new Error(failures.join(" · "));
      set({ status: "idle", lastSyncedAt: Date.now() });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      set({ status: offline ? "offline" : "error", error: offline ? null : message });
    }
  })();
  try {
    await running;
  } finally {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Sync in a moment. Several calls in a row cause one sync. */
export function requestSync(delay = 800) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow();
  }, delay);
}

let started = false;
/** Start syncing in the background. Call once, from the app's root provider. */
export function startSync() {
  if (started || typeof window === "undefined") return () => {};
  started = true;
  void syncNow();
  const interval = setInterval(() => void syncNow(), 30_000);
  const online = () => void syncNow();
  const offline = () => set({ status: "offline", live: false });
  const visible = () => document.visibilityState === "visible" && void syncNow();
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  document.addEventListener("visibilitychange", visible);
  // When the head scout switches events, follow them.
  const onSettings = () => {
    requestSync(200);
  };
  db.settings.hook("updating", onSettings);
  db.settings.hook("creating", onSettings);
  return () => {
    started = false;
    clearInterval(interval);
    window.removeEventListener("online", online);
    window.removeEventListener("offline", offline);
    document.removeEventListener("visibilitychange", visible);
    db.settings.hook("updating").unsubscribe(onSettings);
    db.settings.hook("creating").unsubscribe(onSettings);
  };
}
