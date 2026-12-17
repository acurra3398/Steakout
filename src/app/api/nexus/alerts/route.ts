import { HttpError, requireLead, route } from "@/lib/server/auth";
import { supabaseAdmin } from "@/lib/server/admin";
import { parseNexusKey, type SentAlert } from "@/lib/nexus/types";

/**
 * GET /api/nexus/alerts?event=2027mnbt (TBA event key)
 * Head scouts only. The last shift alerts sent for the event, newest first.
 */
export const GET = route(async (req) => {
  await requireLead(req);
  const event = parseNexusKey(new URL(req.url).searchParams.get("event"));
  if (!event) throw new HttpError(400, "Add an event key, like ?event=2027mnbt");
  const { data, error } = await supabaseAdmin()
    .from("notifications_sent")
    .select("scout_id, match_key, sent_at, channels")
    .eq("event_key", event)
    .order("sent_at", { ascending: false })
    .limit(8);
  if (error) throw new Error(`Reading alerts failed: ${error.message}`);
  const alerts: SentAlert[] = (data ?? []).map((r) => ({
    scoutId: r.scout_id,
    matchKey: r.match_key,
    sentAt: Number(r.sent_at),
    channels: r.channels ?? [],
  }));
  return Response.json({ alerts });
});
