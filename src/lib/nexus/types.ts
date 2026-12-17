import { z } from "zod";

/**
 * FRC Nexus (frc.nexus) live queuing, as Steakout uses it.
 *
 * Raw shapes follow the Nexus API v1 (GET /event/{key} and the live event status
 * webhook, which sends the same body). Parsing is lenient on purpose: the full set
 * of match statuses isn't documented, and the real API leaves `nowQueuing` out
 * when nothing is queuing. Times are Unix ms, re-estimated on every update.
 */

const ms = z.number().finite().nullable().optional().catch(null);
const teams = z
  .array(z.union([z.string(), z.number()]).nullable())
  .nullable()
  .optional()
  .catch(null);

export const NexusRawMatch = z.object({
  label: z.string().min(1),
  status: z.string().nullable().optional().catch(null),
  redTeams: teams,
  blueTeams: teams,
  times: z
    .object({
      estimatedQueueTime: ms,
      estimatedOnDeckTime: ms,
      estimatedOnFieldTime: ms,
      estimatedStartTime: ms,
      actualQueueTime: ms,
    })
    .nullable()
    .optional()
    .catch(null),
  replayOf: z.string().nullable().optional().catch(null),
});
export type NexusRawMatch = z.infer<typeof NexusRawMatch>;

export const NexusRawStatus = z.object({
  eventKey: z.string().min(1),
  dataAsOfTime: z.number().finite(),
  nowQueuing: z.string().nullable().optional().catch(null),
  /** Parsed one by one in parseRawStatus, so one odd match doesn't drop the rest. */
  matches: z.array(z.unknown()).optional().catch([]),
});
export interface NexusRawStatus {
  eventKey: string;
  dataAsOfTime: number;
  nowQueuing: string | null;
  matches: NexusRawMatch[];
}

/** A raw live status, or null when the body isn't one. Unknown fields are dropped. */
export function parseRawStatus(body: unknown): NexusRawStatus | null {
  const top = NexusRawStatus.safeParse(body);
  if (!top.success) return null;
  const matches: NexusRawMatch[] = [];
  for (const m of top.data.matches ?? []) {
    const parsed = NexusRawMatch.safeParse(m);
    if (parsed.success) matches.push(parsed.data);
  }
  return {
    eventKey: top.data.eventKey,
    dataAsOfTime: top.data.dataAsOfTime,
    nowQueuing: top.data.nowQueuing ?? null,
    matches,
  };
}

/** Nexus event keys look like TBA's: 2027mnbt. Lowercase letters and digits only. */
export function parseNexusKey(key: string | null | undefined): string | null {
  const k = key?.trim().toLowerCase() ?? "";
  return /^[a-z0-9]{3,32}$/.test(k) ? k : null;
}

export interface NexusTimes {
  queue: number | null;
  onDeck: number | null;
  onField: number | null;
  start: number | null;
  /** When the match actually started queuing. */
  queuedAt: number | null;
}

export interface NexusMatch {
  /** Nexus's own label: "Qualification 24", "Playoff 8 Replay". */
  label: string;
  /** TBA match key, or null for practice and labels we don't know. */
  matchKey: string | null;
  /** Short label in the app's style: "Q24", "SF8", "P4", "Q24 replay". */
  short: string;
  status: string | null;
  red: string[];
  blue: string[];
  times: NexusTimes;
  replay: boolean;
}

export interface NexusStatus {
  /** Nexus's event key. */
  eventKey: string;
  /** The TBA event key the match keys were made with. */
  tbaEventKey: string;
  dataAsOf: number;
  /** Nexus's label for the match queuing now, and the same as a short label and TBA key. */
  nowQueuing: string | null;
  nowQueuingShort: string | null;
  nowQueuingKey: string | null;
  matches: NexusMatch[];
}

/** Which server pieces are configured. Booleans only, never values. */
export interface NexusSetup {
  nexusKey: boolean;
  webhookToken: boolean;
  push: boolean;
  slack: boolean;
}

/** What GET /api/nexus/status answers. */
export interface NexusStatusResponse {
  status: NexusStatus | null;
  error: string | null;
  lastWebhookAt: number | null;
  setup: NexusSetup;
}

/** A public link to the event on frc.nexus. Nexus asks for one wherever its data shows. */
export const nexusEventUrl = (key: string) => `https://frc.nexus/en/event/${encodeURIComponent(key)}`;

export const DEFAULT_HEADS_UP_MIN = 15;

/** POST /api/nexus/test answers this. */
export interface TestAlertResult {
  push: { sent: number; failed: number; phones: number };
  slack: "sent" | "failed" | "off";
}

/** One row of GET /api/nexus/alerts. */
export interface SentAlert {
  scoutId: string;
  matchKey: string;
  sentAt: number;
  channels: string[];
}
