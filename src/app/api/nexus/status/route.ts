import { after } from "next/server";
import { HttpError, requireMember, route } from "@/lib/server/auth";
import { normalizeStatus } from "@/lib/nexus/normalize";
import { nexusSetup } from "@/lib/nexus/server/api";
import { dispatch } from "@/lib/nexus/server/dispatch";
import { latestStatus } from "@/lib/nexus/server/status";
import { parseNexusKey, type NexusStatusResponse } from "@/lib/nexus/types";

/**
 * GET /api/nexus/status?event=2027mnbt&tba=2027mnbt
 * Members only. The event's live queuing status from FRC Nexus, with TBA match
 * keys made from `tba` (default: the same as `event`). Answers a
 * NexusStatusResponse; when Nexus fails, `error` says why and `status` is the
 * last one we have, if any.
 *
 * Whenever this goes to Nexus (at most every 15 s per event), it also checks
 * who needs a shift alert, after the response is sent.
 */
export const GET = route(async (req) => {
  await requireMember(req);
  const url = new URL(req.url);
  const key = parseNexusKey(url.searchParams.get("event"));
  if (!key) throw new HttpError(400, "Add a Nexus event key, like ?event=2027mnbt");
  const tbaKey = parseNexusKey(url.searchParams.get("tba")) ?? key;

  const { value, fresh } = latestStatus(key);
  const latest = await value;
  const raw = latest.raw;
  if (fresh && raw) {
    const origin = url.origin;
    after(() =>
      dispatch(raw, { origin }).catch((e: unknown) =>
        console.error("Nexus alerts failed:", e instanceof Error ? e.message : e),
      ),
    );
  }

  const body: NexusStatusResponse = {
    status: raw ? normalizeStatus(raw, tbaKey) : null,
    error: latest.error,
    lastWebhookAt: latest.lastWebhookAt,
    setup: nexusSetup(),
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
});
