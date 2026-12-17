import { z } from "zod";
import { requireMember, route } from "@/lib/server/auth";
import { readBody } from "@/lib/server/members";
import { deleteSubscription, saveSubscription } from "@/lib/nexus/server/push";

const key = z.string().min(8).max(256).regex(/^[A-Za-z0-9_-]+=*$/, { error: "That subscription key isn't valid" });
const endpoint = z
  .url({ protocol: /^https$/, error: "That push address isn't valid" })
  .max(2048, { error: "That push address is too long" });

const Subscribe = z.object({ endpoint, keys: z.object({ p256dh: key, auth: key }) });
const Unsubscribe = z.object({ endpoint });

/**
 * POST /api/push/subscribe  { endpoint, keys: { p256dh, auth } }  (a PushSubscription's JSON)
 * Members only. This phone gets shift alerts for the caller. Saving the same
 * endpoint again moves it to whoever is signed in now.
 */
export const POST = route(async (req) => {
  const { member } = await requireMember(req);
  const body = await readBody(req, Subscribe);
  await saveSubscription(member.id, { endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth });
  return Response.json({ ok: true });
});

/** DELETE /api/push/subscribe  { endpoint }: stop alerts on this phone. */
export const DELETE = route(async (req) => {
  const { member } = await requireMember(req);
  const body = await readBody(req, Unsubscribe);
  await deleteSubscription(member.id, body.endpoint);
  return Response.json({ ok: true });
});
