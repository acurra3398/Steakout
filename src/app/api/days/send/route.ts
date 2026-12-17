import { z } from "zod";
import { requireLead, route } from "@/lib/server/auth";
import { readBody } from "@/lib/server/members";
import { sendDay } from "@/lib/days/server";

const Body = z.object({
  eventKey: z.string().regex(/^[a-z0-9]{3,32}$/i, { error: "That event key isn't valid" }),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "That day isn't valid" }),
  /** "8:30 AM": when to be in the stands, worked out from the schedule on the head scout's phone. */
  by: z
    .string()
    .regex(/^[0-9]{1,2}:[0-9]{2}(\s?[AP]M)?$/i, { error: "That time isn't valid" })
    .nullable()
    .optional(),
  force: z.boolean().optional(),
});

/**
 * POST /api/days/send  { eventKey, day, by?, force? }
 * Head scouts only. Tells each person with a plan for the day what they're doing,
 * by push and (if set up) Slack. Without `force`, only people whose plan changed
 * since they were last told. Answers a DaySendResult.
 */
export const POST = route(async (req) => {
  await requireLead(req);
  const body = await readBody(req, Body);
  const result = await sendDay({
    eventKey: body.eventKey,
    day: body.day,
    by: body.by?.trim() || null,
    force: body.force ?? false,
    origin: new URL(req.url).origin,
  });
  return Response.json(result);
});
