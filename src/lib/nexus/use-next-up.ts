"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { game } from "@/game";
import { compatibleReport, outstanding } from "@/lib/schedule";
import { useNow } from "@/lib/hooks";
import { useNexus } from "./client";
import { nextUp, type NextUp, type PlanAssignment } from "./plan";
import type { NexusStatus } from "./types";

/** A status this old says nothing useful about when a match starts. */
const TOO_OLD_MS = 3 * 60 * 60_000;

export interface NextUpBanner extends NextUp {
  status: NexusStatus;
  now: number;
}

/**
 * This scout's next match on Nexus, when it's time to head over (inside the
 * head scout's heads-up time, or queuing). Null otherwise, or with alerts off.
 */
export function useNextUp(memberId: string): NextUpBanner | null {
  const { config, data } = useNexus();
  const now = useNow(15_000);
  const tbaKey = config?.tbaKey ?? null;

  const mine = useLiveQuery(async (): Promise<PlanAssignment[]> => {
    if (!tbaKey) return [];
    const [assignments, reports] = await Promise.all([
      db.assignments
        .where("eventKey")
        .equals(tbaKey)
        .filter((a) => a.scoutId === memberId && !a.deletedAt)
        .toArray(),
      db.reports
        .where("eventKey")
        .equals(tbaKey)
        .filter((r) => r.scoutId === memberId && r.submittedAt != null && compatibleReport(r,tbaKey,game))
        .toArray(),
    ]);
    return outstanding(assignments, reports)
      .map((a) => ({ matchKey: a.matchKey, station: a.station, scoutId: a.scoutId }));
  }, [tbaKey, memberId]);

  const status = data?.status;
  if (!config?.on || !status || !mine?.length) return null;
  if (now - status.dataAsOf > TOO_OLD_MS) return null;
  const next = nextUp(status, mine, now, config.headsUpMs);
  return next?.due ? { ...next, status, now } : null;
}
