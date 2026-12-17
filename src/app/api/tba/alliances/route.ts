import { fromTba, type AlliancesResponse } from "@/lib/alliances";
import { createCache } from "@/lib/nexus/server/api";
import { HttpError, requireMember, route } from "@/lib/server/auth";
import { tba } from "@/lib/tba/client";
import { parseEventKey } from "@/lib/tba/normalize";

/** Phones on the pick list ask every 10 s during selection; TBA gets asked at most every 8 s per event. */
const cache = createCache<AlliancesResponse>(8_000);

async function load(key: string): Promise<AlliancesResponse> {
  try {
    return { alliances: fromTba(await tba(`/event/${key}/alliances`)), error: null };
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return { alliances: null, error: null };
    return { alliances: null, error: e instanceof Error ? e.message : "Couldn't reach The Blue Alliance" };
  }
}

/**
 * GET /api/tba/alliances?key=2026mdbob
 * Members only. The event's alliances from TBA as team numbers, captain first,
 * in seed order. `alliances` is null until TBA has any.
 */
export const GET = route(async (req) => {
  await requireMember(req);
  const key = parseEventKey(new URL(req.url).searchParams.get("key"));
  if (!key) throw new HttpError(400, "Add an event key, like ?key=2026mdbob");
  const body = await cache.get(key, () => load(key)).value;
  return Response.json(body, { headers: { "Cache-Control": "private, max-age=5" } });
});
