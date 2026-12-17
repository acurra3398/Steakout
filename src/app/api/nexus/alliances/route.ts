import { fromNexus, type AlliancesResponse } from "@/lib/alliances";
import { createCache, nexusGet } from "@/lib/nexus/server/api";
import { parseNexusKey } from "@/lib/nexus/types";
import { HttpError, requireMember, route } from "@/lib/server/auth";

/** Phones on the pick list ask every 10 s during selection; Nexus gets asked at most every 8 s per event. */
const cache = createCache<AlliancesResponse>(8_000);

async function load(key: string): Promise<AlliancesResponse> {
  const got = await nexusGet(`/event/${encodeURIComponent(key)}/alliances`);
  if (got.ok) return { alliances: fromNexus(got.body), error: null };
  // 404: no alliances on Nexus for this event (yet). Not an error.
  return { alliances: null, error: got.notFound ? null : got.error };
}

/**
 * GET /api/nexus/alliances?event=2027mnbt
 * Members only. The event's alliances from FRC Nexus as team numbers, captain
 * first, in seed order. `alliances` is null until Nexus has any.
 */
export const GET = route(async (req) => {
  await requireMember(req);
  const key = parseNexusKey(new URL(req.url).searchParams.get("event"));
  if (!key) throw new HttpError(400, "Add a Nexus event key, like ?event=2027mnbt");
  const body = await cache.get(key, () => load(key)).value;
  return Response.json(body, { headers: { "Cache-Control": "private, max-age=5" } });
});
