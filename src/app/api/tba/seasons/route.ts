import { connection } from "next/server";
import { HttpError, requireMember, route } from "@/lib/server/auth";
import { tba } from "@/lib/tba/client";
import { loadSeasons } from "@/lib/tba/load";
import { parseEventKey } from "@/lib/tba/normalize";

/** About 1 + 2 requests per team, 8 at a time: a big event takes several seconds. */
export const maxDuration = 60;

/**
 * GET /api/tba/seasons?event=2026mdbob
 * Members only. Every team at the event, with their season so far for
 * pre-scouting. Answers { seasons: TeamSeason[], epa: Record<team, TeamEpa>,
 * failed: number[] }. Season matches have no score breakdown. `epa` is our own
 * estimate (source "steakout") from all those matches; use it when the event
 * bundle has no Statbotics EPA. `failed` lists teams TBA didn't answer for.
 */
export const GET = route(async (req) => {
  await connection(); // request-time only; see ../event/route.ts
  await requireMember(req);
  const key = parseEventKey(new URL(req.url).searchParams.get("event"));
  if (!key) throw new HttpError(400, "Add an event key, like ?event=2026mdbob");
  return Response.json(await loadSeasons(key, tba));
});
