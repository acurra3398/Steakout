import { connection } from "next/server";
import { HttpError, requireMember, route } from "@/lib/server/auth";
import { statbotics, tba } from "@/lib/tba/client";
import { loadEventBundle } from "@/lib/tba/load";
import { parseEventKey } from "@/lib/tba/normalize";

/**
 * GET /api/tba/event?key=2026mdbob
 * Members only. Answers an EventBundle (see src/lib/tba/types.ts): the event,
 * teams, matches with score breakdowns, OPRs, rankings, and Statbotics EPA.
 * When Statbotics is down, `epa` is {} and `fetched.statbotics` is null.
 */
export const GET = route(async (req) => {
  // Wait for a real request: with Cache Components, Next would otherwise try
  // to prerender this GET at build time and trip over the auth header read.
  await connection();
  await requireMember(req);
  const key = parseEventKey(new URL(req.url).searchParams.get("key"));
  if (!key) throw new HttpError(400, "Add an event key, like ?key=2026mdbob");
  return Response.json(await loadEventBundle(key, { tba, statbotics }));
});
