import { played, sortMatches } from "@/lib/schedule";
import type { EventBundle } from "@/lib/tba/types";
import type { NexusRawMatch, NexusRawStatus } from "./types";

/**
 * A made-up Nexus status for demo mode, built from the demo event: the first
 * unplayed match goes on the field about 4 minutes after `anchor`, then one
 * match every 8 minutes, so countdowns move like at a real event.
 */

export const DEMO_MATCH_MS = 8 * 60_000;
const FIRST_START_MS = 4 * 60_000;

function statusAt(delta: number): string | null {
  if (delta <= -3 * 60_000) return null;
  if (delta <= 0) return "On field";
  if (delta <= DEMO_MATCH_MS) return "On deck";
  if (delta <= 2 * DEMO_MATCH_MS) return "Now queuing";
  if (delta <= 4 * DEMO_MATCH_MS) return "Queuing soon";
  return null;
}

const LEVEL_LABEL: Record<string, (set: number, match: number) => string> = {
  qm: (_s, m) => `Qualification ${m}`,
  sf: (s) => `Playoff ${s}`,
  f: (_s, m) => `Final ${m}`,
};

export function demoNexusRaw(bundle: EventBundle, anchor: number, now: number): NexusRawStatus {
  const order = sortMatches(bundle.matches).filter((m) => LEVEL_LABEL[m.comp_level]);
  const first = Math.max(0, order.findIndex((m) => !played(m)));
  let nowQueuing: string | null = null;
  const matches: NexusRawMatch[] = order.map((m, i) => {
    const start = anchor + FIRST_START_MS + (i - first) * DEMO_MATCH_MS;
    const label = LEVEL_LABEL[m.comp_level](m.set_number, m.match_number);
    const status = statusAt(start - now);
    if (status === "Now queuing") nowQueuing = label;
    const queue = start - 2 * DEMO_MATCH_MS;
    return {
      label,
      status,
      redTeams: m.alliances.red.team_keys.map((k) => k.replace(/^frc/, "")),
      blueTeams: m.alliances.blue.team_keys.map((k) => k.replace(/^frc/, "")),
      times: {
        estimatedQueueTime: queue,
        estimatedOnDeckTime: start - DEMO_MATCH_MS,
        estimatedOnFieldTime: start - 2 * 60_000,
        estimatedStartTime: start,
        actualQueueTime: queue <= now ? queue : null,
      },
      replayOf: null,
    };
  });
  return { eventKey: bundle.key, dataAsOfTime: now - 20_000, nowQueuing, matches };
}
