import { createCache, nexusGet } from "@/lib/nexus/server/api";
import { parsePits, type PitsResponse } from "@/lib/nexus/pits";
import { parseNexusKey } from "@/lib/nexus/types";
import { HttpError, requireMember, route } from "@/lib/server/auth";

/** Pit maps hardly change during an event: ask Nexus at most every 5 minutes per event. */
const cache = createCache<PitsResponse>(5 * 60_000);

async function load(key: string): Promise<PitsResponse> {
  const got = await nexusGet(`/event/${encodeURIComponent(key)}/pits`);
  if (got.ok) return { pits: parsePits(got.body), found: true, error: null };
  // 404: this event has no pit map on Nexus. Phones show no pit addresses.
  if (got.notFound) return { pits: null, found: false, error: null };
  throw new HttpError(502, got.error);
}

/**
 * GET /api/nexus/pits?event=2027mnbt
 * Members only. Pit addresses from FRC Nexus, `{ "254": "A12" }`. `found` is
 * false when the event has no pit map (Nexus answered 404).
 */
export const GET = route(async (req) => {
  await requireMember(req);
  const key = parseNexusKey(new URL(req.url).searchParams.get("event"));
  if (!key) throw new HttpError(400, "Add a Nexus event key, like ?event=2027mnbt");
  const body = await cache.get(key, () => load(key)).value;
  return Response.json(body, { headers: { "Cache-Control": "private, max-age=60" } });
});
