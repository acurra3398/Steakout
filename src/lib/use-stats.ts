"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { games } from "@/game";
import { db } from "./db";
import { useCurrentEvent } from "./event";
import type { MatchVideo, Note, Photo } from "./model";
import { eventStats, type EventStats } from "./stats";
import { matchVideoPlan, type PlannedVideo } from "./video";

const live = <T extends { deletedAt?: number | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

/** Everything scouted at the current event, live from this device's copy. */
export function useEventRecords(eventKey: string | null | undefined) {
  return useLiveQuery(async () => {
    if (!eventKey) return null;
    const [reports, corrections, pit, notes, videos, photos] = await Promise.all([
      db.reports.where("eventKey").equals(eventKey).toArray(),
      db.corrections.where("eventKey").equals(eventKey).toArray(),
      db.pit.where("eventKey").equals(eventKey).toArray(),
      db.notes.where("eventKey").equals(eventKey).toArray(),
      db.videos.where("eventKey").equals(eventKey).toArray(),
      db.photos.where("eventKey").equals(eventKey).toArray(),
    ]);
    return {
      reports,
      corrections,
      pit: live(pit),
      notes: live(notes) as Note[],
      videos: live(videos) as MatchVideo[],
      photos: live(photos) as Photo[],
    };
  }, [eventKey]);
}

/**
 * Stats for the current event: per-team numbers with their evidence, trust,
 * claims vs reality, TBA checks, and the video plan for every match.
 * Recomputes whenever anything synced changes. Undefined while loading.
 */
export function useEventStats(): (EventStats & { videos: Record<string, PlannedVideo> }) | null | undefined {
  const { eventKey, bundle } = useCurrentEvent();
  const records = useEventRecords(eventKey);
  return useMemo(() => {
    if (records === undefined || bundle === undefined) return undefined;
    if (!records || !bundle) return null;
    const game = games.get(bundle.event.year);
    if (!game || bundle.key !== eventKey) return null;
    const stats = eventStats({
      game,
      reports: records.reports,
      corrections: records.corrections,
      pit: records.pit,
      bundle,
    });
    const videos = matchVideoPlan(
      bundle,
      records.videos.map((v) => ({ matchKey: v.matchKey, videoId: v.videoId, startSeconds: v.startSeconds, source: v.source })),
    );
    return { ...stats, videos };
  }, [records, bundle, eventKey]);
}
