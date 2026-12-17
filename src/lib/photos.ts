"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, useSyncExternalStore } from "react";
import { db, saveLocal } from "./db";
import { newId, type Photo } from "./model";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { refreshPending, requestSync, save } from "./sync";

/*
 * Robot photos.
 *
 * Taking one: the phone shrinks it (about 1600 px on the long edge, about
 * 200 KB of JPEG, turned the right way up), keeps the bytes in db.photoBlobs
 * and saves a Photo row with path null. sync.ts uploads the bytes when there
 * is internet, then fills in path. Photos never go in QR codes.
 *
 * Showing one: from the bytes on this phone if it took the photo and hasn't
 * uploaded it yet, else from this phone's photo cache, else downloaded from
 * Supabase storage (then cached, so it still shows offline next time).
 */

/** Longest side of a saved photo, in pixels. */
export const PHOTO_MAX_EDGE = 1600;
/** What a saved photo should weigh. */
export const PHOTO_TARGET_BYTES = 200 * 1024;
/** "About 200 KB": anything up to this much over the target is fine. */
const TOLERANCE = 1.15;
/** The storage bucket refuses anything bigger. */
export const PHOTO_HARD_LIMIT = 2 * 1024 * 1024;
/** Don't shrink below this long edge just to save bytes. */
const MIN_EDGE = 800;
const FIRST_QUALITY = 0.8;
const MIN_QUALITY = 0.6;
const MAX_TRIES = 8;

/** A photo problem with a message that's ready to show. */
export class PhotoError extends Error {
  name = "PhotoError";
}

// ------------------------------------------------------------------ sizing (pure)

/** Width and height that fit inside maxEdge on the long side, keeping the shape. Never scales up. */
export function fitWithin(width: number, height: number, maxEdge = PHOTO_MAX_EDGE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) throw new RangeError("Photo has no size");
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** One try at encoding: the size (as a share of the fitted size) and JPEG quality. */
export interface Attempt {
  scale: number;
  quality: number;
}

export const FIRST_ATTEMPT: Attempt = { scale: 1, quality: FIRST_QUALITY };

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * What to try after an encode came out `bytes` big, or null to keep it.
 * Lowers quality first (0.8, 0.7, 0.6). Then shrinks the picture straight to
 * the size that should fit (JPEG bytes grow with the pixel count), but never
 * below MIN_EDGE on the long side.
 */
export function nextAttempt(prev: Attempt, bytes: number, fittedEdge: number, target = PHOTO_TARGET_BYTES): Attempt | null {
  if (bytes <= target * TOLERANCE) return null;
  if (prev.quality - 0.1 >= MIN_QUALITY - 1e-9) return { scale: prev.scale, quality: round2(prev.quality - 0.1) };
  const minScale = Math.min(1, MIN_EDGE / fittedEdge);
  if (prev.scale <= minScale + 1e-9) return null;
  const scale = Math.max(minScale, round2(prev.scale * Math.sqrt(target / bytes) * 0.95));
  return { scale, quality: prev.quality };
}

/** Pixel size for an attempt. */
export function attemptSize(fitted: { width: number; height: number }, a: Attempt) {
  return {
    width: Math.max(1, Math.round(fitted.width * a.scale)),
    height: Math.max(1, Math.round(fitted.height * a.scale)),
  };
}

// ------------------------------------------------------------------ shrinking (browser)

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

/**
 * Decode a photo, turned the way the camera meant (EXIF orientation).
 * An <img> applies EXIF orientation in every browser since 2020 (iOS 13.4),
 * both in naturalWidth/Height and when drawn to a canvas. createImageBitmap is
 * the fallback for formats the <img> path can't read.
 */
async function decode(file: Blob): Promise<Decoded> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
  }
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // fall through
    }
  }
  throw new PhotoError("Couldn't read that photo. Try taking it again");
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoError("Couldn't shrink that photo. Try again"))), "image/jpeg", quality),
  );
}

/**
 * Shrink a photo on the device: about 1600 px on the long edge and about
 * 200 KB of JPEG, right way up. The JPEG carries no EXIF (no location).
 */
export async function compressPhoto(file: Blob): Promise<Blob> {
  const img = await decode(file);
  const canvas = document.createElement("canvas");
  try {
    const fitted = fitWithin(img.width, img.height);
    const edge = Math.max(fitted.width, fitted.height);
    let attempt = FIRST_ATTEMPT;
    let out: Blob | null = null;
    for (let i = 0; i < MAX_TRIES; i++) {
      const { width, height } = attemptSize(fitted, attempt);
      if (canvas.width !== width || canvas.height !== height || !out) {
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new PhotoError("This phone can't shrink photos. Try another browser");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img.source, 0, 0, width, height);
      }
      out = await toJpeg(canvas, attempt.quality);
      const next = nextAttempt(attempt, out.size, edge);
      if (!next) break;
      attempt = next;
    }
    if (!out || out.size > PHOTO_HARD_LIMIT) throw new PhotoError("That photo is too big to save. Try another");
    return out;
  } finally {
    // iOS keeps canvas memory until the canvas is sized down.
    canvas.width = 0;
    canvas.height = 0;
    img.close();
  }
}

// ------------------------------------------------------------------ cache

const CACHE = "steakout-photos-v1";
const cacheUrl = (id: string) => `/__photo-cache/${encodeURIComponent(id)}.jpg`;

async function openCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return null;
  try {
    return await caches.open(CACHE);
  } catch {
    return null;
  }
}

async function cacheGet(id: string): Promise<Blob | null> {
  const c = await openCache();
  const res = await c?.match(cacheUrl(id));
  return res ? await res.blob() : null;
}

async function cachePut(id: string, blob: Blob): Promise<void> {
  const c = await openCache();
  await c?.put(cacheUrl(id), new Response(blob, { headers: { "Content-Type": blob.type || "image/jpeg" } })).catch(() => {});
}

async function cacheDelete(id: string): Promise<void> {
  const c = await openCache();
  await c?.delete(cacheUrl(id)).catch(() => {});
}

const inflight = new Map<string, Promise<Blob | null>>();

/** Download an uploaded photo (members only, by RLS) and keep a copy for offline. */
function download(id: string, path: string): Promise<Blob | null> {
  let p = inflight.get(id);
  if (!p) {
    p = (async () => {
      const { data, error } = await getSupabase().storage.from("photos").download(path);
      if (error || !data) return null;
      await cachePut(id, data);
      return data;
    })()
      .catch(() => null)
      .finally(() => inflight.delete(id));
    inflight.set(id, p);
  }
  return p;
}

// ------------------------------------------------------------------ saving

export interface PhotoOwner {
  eventKey: string;
  team: number;
  scoutId: string;
  scoutName: string;
}

/** Save shrunk photo bytes on this device and a Photo row (path null) that syncs. */
export async function storePhoto(blob: Blob, owner: PhotoOwner, caption: string | null = null): Promise<Photo> {
  const photo: Photo = {
    id: newId(),
    updatedAt: Date.now(),
    deletedAt: null,
    eventKey: owner.eventKey,
    team: owner.team,
    path: null,
    scoutId: owner.scoutId,
    scoutName: owner.scoutName,
    caption,
    createdAt: Date.now(),
  };
  // One transaction, so a sync can never see the bytes without their row (it would throw them away).
  const put = (bytes: Blob | ArrayBuffer) =>
    db.transaction("rw", db.photos, db.photoBlobs, async () => {
      await db.photoBlobs.put({ id: photo.id, blob: bytes });
      await saveLocal("photos", photo);
    });
  try {
    await put(blob);
  } catch {
    // Safari private tabs can't keep a Blob in IndexedDB, but can keep its bytes.
    try {
      await put(await blob.arrayBuffer());
    } catch {
      throw new PhotoError("Couldn't save the photo on this phone. Free up some storage and try again");
    }
  }
  // A second copy outlives the upload, so this phone still shows it offline afterwards.
  await cachePut(photo.id, blob);
  await refreshPending();
  requestSync();
  return photo;
}

/** Shrink and save one photo. Throws a PhotoError whose message is ready to show. */
export async function addPhoto(file: Blob, owner: PhotoOwner): Promise<Photo> {
  try {
    return await storePhoto(await compressPhoto(file), owner);
  } catch (e) {
    if (e instanceof PhotoError) throw e;
    throw new PhotoError("Couldn't save that photo. Try again");
  }
}

/** Soft delete. A photo that never uploaded loses its bytes here, so it never spends the venue's internet. */
export async function deletePhoto(photo: Photo): Promise<void> {
  await save("photos", { ...photo, deletedAt: Date.now() });
  if (!photo.path) await db.photoBlobs.delete(photo.id);
  await cacheDelete(photo.id);
  await refreshPending();
}

export async function setPhotoCaption(photo: Photo, caption: string): Promise<void> {
  const next = caption.trim() || null;
  if (next === (photo.caption ?? null)) return;
  const fresh = (await db.photos.get(photo.id)) ?? photo;
  await save("photos", { ...fresh, caption: next });
}

// ------------------------------------------------------------------ showing

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * Where a photo's picture comes from.
 * - loading: still looking
 * - local: bytes on this phone, not uploaded yet
 * - cached / remote: uploaded; from this phone's cache, or just downloaded
 * - offline: uploaded, but not on this phone and there's no internet
 * - elsewhere: taken on another phone that hasn't uploaded it yet
 */
export type PhotoSourceState = "loading" | "local" | "cached" | "remote" | "offline" | "elsewhere";

type PhotoRef = Pick<Photo, "id" | "path">;

/** The picture for a photo as an object URL, and where it came from. */
export function usePhotoSource(photo: PhotoRef | null | undefined): { url: string | null; state: PhotoSourceState } {
  const id = photo?.id ?? null;
  const path = photo?.path ?? null;
  const online = useOnline();
  const blob = useLiveQuery(async () => {
    const bytes = id ? (await db.photoBlobs.get(id))?.blob : undefined;
    if (!bytes) return null;
    return bytes instanceof Blob ? bytes : new Blob([bytes], { type: "image/jpeg" });
  }, [id]);
  const [found, setFound] = useState<{ key: string; url: string | null; state: PhotoSourceState } | null>(null);
  const key = `${id}|${path}|${blob ? "b" : "-"}|${online ? 1 : 0}`;

  useEffect(() => {
    if (!id || blob === undefined) return;
    let cancelled = false;
    let url: string | null = null;
    const done = (b: Blob | null, state: PhotoSourceState) => {
      if (cancelled) return;
      url = b ? URL.createObjectURL(b) : null;
      setFound({ key, url, state });
    };
    void (async () => {
      if (blob) return done(blob, "local");
      const cached = await cacheGet(id).catch(() => null);
      if (cached) return done(cached, "cached");
      if (!path) return done(null, "elsewhere");
      if (!online || !isSupabaseConfigured()) return done(null, "offline");
      const got = await download(id, path);
      done(got, got ? "remote" : "offline");
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, path, blob, online, key]);

  if (!id) return { url: null, state: "elsewhere" };
  if (!found || found.key !== key) return { url: null, state: "loading" };
  return { url: found.url, state: found.state };
}

/**
 * The picture for a photo as a URL for <img src>, or null while loading or
 * when it can't be shown (offline, or not uploaded from another phone yet).
 */
export function usePhotoUrl(photo: PhotoRef | null | undefined): string | null {
  return usePhotoSource(photo).url;
}

/** Plain words for a photo's upload state, for under a photo. */
export function photoStatus(photo: Pick<Photo, "path">, hasLocalBytes: boolean): string {
  if (photo.path) return "Uploaded";
  if (hasLocalBytes) return "Uploads when there's internet";
  return "On another phone, not uploaded yet";
}
