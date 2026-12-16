import "server-only";
import { HttpError } from "@/lib/server/auth";

/**
 * Server-side fetchers for The Blue Alliance (TBA) API v3 and Statbotics v3.
 * The TBA key lives only in the server env (TBA_KEY) and never reaches a phone.
 */

const TBA_BASE = "https://www.thebluealliance.com/api/v3";
const STATBOTICS_BASE = "https://api.statbotics.io/v3";
export const TBA_TIMEOUT_MS = 10_000;
export const STATBOTICS_TIMEOUT_MS = 4_000;
const RETRY_DELAY_MS = 400;

export interface TbaOptions {
  /** Message for a 404, e.g. "TBA has no event 2026xyz". */
  notFound?: string;
}

/** AbortSignal.timeout rejects with a DOMException named TimeoutError (AbortError in some runtimes). */
const isTimeout = (e: unknown) => {
  const name = (e as { name?: unknown } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function tbaFetch(path: string, key: string): Promise<Response> {
  try {
    return await fetch(`${TBA_BASE}${path}`, {
      headers: { "X-TBA-Auth-Key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(TBA_TIMEOUT_MS),
    });
  } catch (e) {
    if (isTimeout(e)) throw new HttpError(504, "The Blue Alliance didn't answer within 10 seconds. Try again.");
    throw new HttpError(502, "Couldn't reach The Blue Alliance. Try again in a minute.");
  }
}

/**
 * GET a TBA API v3 path, like "/event/2026mdbob/matches", and return its JSON.
 *
 * - 10 s timeout per try.
 * - A 5xx is retried once.
 * - TBA's 401 (bad or missing key) becomes a 502 with a clear message. It is
 *   the server's key that's wrong, not the scout's sign-in, so it must not be
 *   a 401 that makes the app ask them to sign in again.
 * - 404 stays 404 ("no such event"), with `opts.notFound` as the message.
 */
export async function tba<T = unknown>(path: string, opts: TbaOptions = {}): Promise<T> {
  const key = process.env.TBA_KEY;
  if (!key) throw new HttpError(503, "The server has no TBA key yet. Set TBA_KEY (thebluealliance.com/account).");

  let res = await tbaFetch(path, key);
  if (res.status >= 500) {
    await sleep(RETRY_DELAY_MS);
    res = await tbaFetch(path, key);
  }

  if (res.status === 401) {
    throw new HttpError(502, "The Blue Alliance turned down the server's API key. Check TBA_KEY.");
  }
  if (res.status === 404) throw new HttpError(404, opts.notFound ?? `The Blue Alliance has nothing at ${path}.`);
  if (res.status >= 500) {
    throw new HttpError(502, `The Blue Alliance is having trouble (HTTP ${res.status}). Try again in a minute.`);
  }
  if (!res.ok) throw new HttpError(502, `The Blue Alliance answered HTTP ${res.status} for ${path}.`);

  try {
    return (await res.json()) as T;
  } catch (e) {
    if (isTimeout(e)) throw new HttpError(504, "The Blue Alliance didn't finish answering within 10 seconds. Try again.");
    throw new HttpError(502, "The Blue Alliance sent something that isn't JSON.");
  }
}

/**
 * GET a Statbotics v3 path, like "/team_events?event=2026mdbob", or null on
 * any failure (4 s timeout, error status, bad JSON). Statbotics has been down
 * since the 2026 season ended, so callers must work without it.
 */
export async function statbotics<T = unknown>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${STATBOTICS_BASE}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(STATBOTICS_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
