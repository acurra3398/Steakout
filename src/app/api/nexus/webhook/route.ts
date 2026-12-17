import { after } from "next/server";
import { HttpError, route } from "@/lib/server/auth";
import { dispatch } from "@/lib/nexus/server/dispatch";
import { acceptStatus, mergeMatch, readState } from "@/lib/nexus/server/state";
import { tokensMatch } from "@/lib/nexus/server/token";
import { NexusRawMatch, parseRawStatus, type NexusRawStatus } from "@/lib/nexus/types";

/**
 * POST /api/nexus/webhook
 * Nexus calls this on every live status change (register it at frc.nexus/api).
 * The Nexus-Token header must match NEXUS_WEBHOOK_TOKEN.
 *
 * Nexus doesn't retry and disables endpoints that keep failing, so once the token
 * checks out this always answers 200, quickly: alerts go out after the response.
 * Repeats and out-of-order sends are normal; an older dataAsOfTime is ignored.
 */
export const POST = route(async (req) => {
  const expected = process.env.NEXUS_WEBHOOK_TOKEN;
  if (!expected) throw new HttpError(503, "The webhook isn't set up. Set NEXUS_WEBHOOK_TOKEN");
  if (!tokensMatch(req.headers.get("nexus-token"), expected)) throw new HttpError(401, "Wrong Nexus-Token");

  const body: unknown = await req.json().catch(() => null);
  try {
    const raw = await toStatus(body);
    if (!raw) return Response.json({ ok: true, ignored: "not a live status" });
    const accepted = await acceptStatus(raw, "webhook");
    if (!accepted) return Response.json({ ok: true, ignored: "older than what we have" });
    const origin = new URL(req.url).origin;
    after(() =>
      dispatch(raw, { origin }).catch((e: unknown) =>
        console.error("Nexus alerts failed:", e instanceof Error ? e.message : e),
      ),
    );
    return Response.json({ ok: true });
  } catch (e) {
    // Our problem, not Nexus's: log it and still say 200 so Nexus keeps the webhook on.
    console.error("Nexus webhook:", e instanceof Error ? e.message : e);
    return Response.json({ ok: false });
  }
});

/** The live event status as is, or a single-match update folded into what we have. */
async function toStatus(body: unknown): Promise<NexusRawStatus | null> {
  const full = parseRawStatus(body);
  if (full && Array.isArray((body as { matches?: unknown }).matches)) return full;
  const b = body as { eventKey?: unknown; dataAsOfTime?: unknown; match?: unknown } | null;
  const match = NexusRawMatch.safeParse(b?.match);
  if (typeof b?.eventKey !== "string" || typeof b.dataAsOfTime !== "number" || !match.success) return full;
  const stored = await readState(b.eventKey);
  if (stored.raw && stored.raw.dataAsOfTime >= b.dataAsOfTime) return null;
  return mergeMatch(stored.raw, { eventKey: b.eventKey, dataAsOfTime: b.dataAsOfTime, match: match.data });
}
