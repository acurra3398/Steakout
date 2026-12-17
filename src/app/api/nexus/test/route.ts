import { HttpError, requireMember, route } from "@/lib/server/auth";
import { createRateLimiter } from "@/lib/server/members";
import { sendPush, subscriptionsFor } from "@/lib/nexus/server/push";
import { postSlackDm, slackIdsFor } from "@/lib/nexus/server/slack";
import type { TestAlertResult } from "@/lib/nexus/types";

const tries = createRateLimiter(5, 10 * 60_000);

/**
 * POST /api/nexus/test
 * Sends the caller a test alert on every phone they turned alerts on for, plus a
 * Slack DM when Slack is set up. Five tries per 10 minutes.
 */
export const POST = route(async (req) => {
  const { user, member } = await requireMember(req);
  if (!tries.take(member.id)) throw new HttpError(429, "That's a lot of test alerts. Try again in a few minutes");

  const subs = await subscriptionsFor([member.id]);
  const push = await sendPush(
    subs,
    {
      title: "Test alert",
      body: "Alerts work on this phone. You'll get one like this before each scouting shift.",
      at: null,
      url: "/",
      tag: "test",
    },
    { ttlSeconds: 120 },
  );

  let slack: TestAlertResult["slack"] = "off";
  if (process.env.SLACK_BOT_TOKEN) {
    const via = user.identities?.some((i) => i.provider === "slack_oidc") ? "slack" : "code";
    const id = (await slackIdsFor([{ id: member.id, via }])).get(member.id);
    if (id) slack = await postSlackDm(id, "Test alert from Steakout. You'll get a DM like this before each scouting shift.");
  }

  const result: TestAlertResult = { push: { ...push, phones: subs.length }, slack };
  return Response.json(result);
});
