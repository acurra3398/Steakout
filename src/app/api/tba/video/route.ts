import { parseMatchKey } from "@/lib/format";
import { HttpError, requireMember, route } from "@/lib/server/auth";
import { tba } from "@/lib/tba/client";
import { parseEventKey, toMatch } from "@/lib/tba/normalize";

export const GET = route(async (req) => {
  await requireMember(req);
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const match = parseMatchKey(key);
  if (!match || !parseEventKey(match.eventKey) || !/^[a-z0-9_]+$/.test(key) || key.length > 50) {
    throw new HttpError(400, "Invalid match key");
  }
  const fresh = toMatch(await tba(`/match/${key}`));
  if (!fresh || fresh.key !== key) throw new HttpError(502, "Unexpected match from The Blue Alliance");
  return Response.json(fresh.videos);
});
