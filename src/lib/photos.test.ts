import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { attemptSize, deletePhoto, FIRST_ATTEMPT, fitWithin, nextAttempt, PHOTO_TARGET_BYTES, storePhoto, type Attempt } from "./photos";

describe("fitWithin", () => {
  it("shrinks the long edge to 1600 and keeps the shape", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  });
  it("never scales up", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it("keeps very thin photos at least a pixel wide", () => {
    expect(fitWithin(10000, 2)).toEqual({ width: 1600, height: 1 });
  });
  it("refuses a photo with no size", () => {
    expect(() => fitWithin(0, 100)).toThrow();
    expect(() => fitWithin(Number.NaN, 100)).toThrow();
  });
});

describe("nextAttempt", () => {
  const big = PHOTO_TARGET_BYTES * 3;

  it("keeps a photo that is about 200 KB", () => {
    expect(nextAttempt(FIRST_ATTEMPT, PHOTO_TARGET_BYTES, 1600)).toBeNull();
    expect(nextAttempt(FIRST_ATTEMPT, PHOTO_TARGET_BYTES * 1.1, 1600)).toBeNull();
  });

  it("lowers quality before shrinking", () => {
    expect(nextAttempt({ scale: 1, quality: 0.8 }, big, 1600)).toEqual({ scale: 1, quality: 0.7 });
    expect(nextAttempt({ scale: 1, quality: 0.7 }, big, 1600)).toEqual({ scale: 1, quality: 0.6 });
  });

  it("then shrinks to the size that should fit", () => {
    // Three times too big: about 1/sqrt(3) of the size, with a little margin.
    expect(nextAttempt({ scale: 1, quality: 0.6 }, big, 1600)).toEqual({ scale: 0.55, quality: 0.6 });
  });

  it("never shrinks below 800 px on the long edge", () => {
    expect(nextAttempt({ scale: 0.55, quality: 0.6 }, big, 1600)).toEqual({ scale: 0.5, quality: 0.6 });
    expect(nextAttempt({ scale: 0.5, quality: 0.6 }, big, 1600)).toBeNull();
  });

  it("doesn't shrink a photo that is already small", () => {
    expect(nextAttempt({ scale: 1, quality: 0.6 }, big, 700)).toBeNull();
  });

  it("always ends within a few tries, even for a photo that never gets small", () => {
    let a: Attempt | null = FIRST_ATTEMPT;
    let tries = 0;
    while (a) {
      tries++;
      a = nextAttempt(a, big, 1600);
    }
    expect(tries).toBeLessThanOrEqual(5);
  });

  it("sizes each attempt from the fitted size", () => {
    expect(attemptSize({ width: 1600, height: 1200 }, { scale: 0.8, quality: 0.7 })).toEqual({ width: 1280, height: 960 });
  });
});

describe("storePhoto and deletePhoto", () => {
  beforeEach(async () => {
    await db.photos.clear();
    await db.photoBlobs.clear();
  });

  const owner = { eventKey: "2026test", team: 254, scoutId: "s1", scoutName: "Scout One" };

  it("keeps the bytes on the device and a row with no path that syncs", async () => {
    const photo = await storePhoto(new Blob(["jpeg"], { type: "image/jpeg" }), owner);
    const row = await db.photos.get(photo.id);
    expect(row).toMatchObject({ eventKey: "2026test", team: 254, path: null, scoutId: "s1", dirty: 1 });
    expect(await db.photoBlobs.get(photo.id)).toBeTruthy();
  });

  it("deletes softly and drops bytes that never uploaded", async () => {
    const photo = await storePhoto(new Blob(["jpeg"], { type: "image/jpeg" }), owner);
    await deletePhoto(photo);
    const row = await db.photos.get(photo.id);
    expect(row?.deletedAt).toBeTypeOf("number");
    expect(row?.dirty).toBe(1);
    expect(await db.photoBlobs.get(photo.id)).toBeUndefined();
  });
});
