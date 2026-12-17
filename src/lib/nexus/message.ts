/**
 * The words of a shift alert. Pure and import-free, so the server (Slack, push)
 * and the tests share one wording.
 */

export interface ShiftAlert {
  /** TBA event key. */
  eventKey: string;
  scoutId: string;
  /** The shift's first match key: the dedupe key, which never changes for a shift. */
  shiftKey: string;
  /** Matches still to come in the shift, in order, with short labels ("Q43"). */
  matches: { matchKey: string; short: string; station: string }[];
  /** The first match still to come. */
  first: {
    matchKey: string;
    short: string;
    station: string;
    /** Team number at that station, from Nexus. */
    team: string | null;
    /** Nexus's estimated start, Unix ms. */
    startAt: number | null;
  };
}

export const ALERT_TITLE = "Head to the stands";

/** "red1" → "Red 1". */
export const stationName = (station: string) => `${station.startsWith("red") ? "Red" : "Blue"} ${station.at(-1)}`;

/** "Q43–Q46", or "Q43" for a one-match shift. */
export function shiftRange(a: ShiftAlert): string {
  const first = a.matches[0]?.short ?? a.first.short;
  const last = a.matches.at(-1)?.short ?? first;
  return first === last ? first : `${first}–${last}`;
}

/**
 * "You're scouting Q43–Q46, starting about 10:42. Q43: Blue 3, 5237."
 * `time` renders the start time; it's left out when Nexus has no estimate.
 */
export function alertBody(a: ShiftAlert, time: (ms: number) => string): string {
  const when = a.first.startAt != null ? `starting about ${time(a.first.startAt)}` : "starting soon";
  const team = a.first.team ? `, ${a.first.team}` : "";
  return `You're scouting ${shiftRange(a)}, ${when}. ${a.first.short}: ${stationName(a.first.station)}${team}.`;
}

/** Where tapping the alert goes: the scouting screen for the first match. */
export function alertPath(a: ShiftAlert): string {
  return `/scout?match=${encodeURIComponent(a.first.matchKey)}&station=${encodeURIComponent(a.first.station)}`;
}

/** Placeholder the service worker swaps for the start time in the phone's own time zone. */
export const TIME_TOKEN = "{time}";

/** What a push message carries. The service worker shows it as is. */
export interface PushPayload {
  title: string;
  body: string;
  /** Replaces TIME_TOKEN in the body. */
  at: number | null;
  /** Same-origin path to open on tap. */
  url: string;
  /** Alerts with the same tag replace each other on the phone. */
  tag: string;
}

export function pushPayload(a: ShiftAlert): PushPayload {
  return {
    title: ALERT_TITLE,
    body: alertBody(a, () => TIME_TOKEN),
    at: a.first.startAt,
    url: alertPath(a),
    tag: `shift:${a.shiftKey}`,
  };
}

/** Escapes text for a Slack message. */
const slackEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The Slack DM. Slack shows `<!date^…>` in each reader's own time zone, and
 * Nexus asks for a link back wherever its data shows.
 */
export function slackText(a: ShiftAlert, opts: { origin: string; nexusUrl: string }): string {
  const body = alertBody(a, (ms) => `<!date^${Math.floor(ms / 1000)}^{time}|soon>`);
  const sentence = body.charAt(0).toLowerCase() + body.slice(1);
  return (
    `${ALERT_TITLE}: ${sentence}\n` +
    `<${opts.origin}${alertPath(a)}|Scout ${slackEscape(a.first.short)}> · times from <${opts.nexusUrl}|frc.nexus>`
  );
}
