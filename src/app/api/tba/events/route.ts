import { connection } from "next/server";
import { HttpError, requireMember, route } from "@/lib/server/auth";
import { tba } from "@/lib/tba/client";
import { parseYear, sortEvents, toEventListItem } from "@/lib/tba/normalize";

/**
 * GET /api/tba/events?year=2026
 * Members only. A light list of that year's events for the event picker:
 * EventListItem[] (key, name, start_date, end_date, city, state_prov,
 * event_type), sorted by start date. Cached privately for an hour.
 */
export const GET = route(async (req) => {
  await connection(); // request-time only; see ../event/route.ts
  await requireMember(req);
  const year = parseYear(new URL(req.url).searchParams.get("year"));
  if (!year) throw new HttpError(400, "Add a season year, like ?year=2026");
  const raw = await tba(`/events/${year}/simple`, { notFound: `The Blue Alliance has no events for ${year}.` });
  const events = sortEvents((Array.isArray(raw) ? raw : []).map(toEventListItem));
  return Response.json(events, { headers: { "Cache-Control": "private, max-age=3600" } });
});
