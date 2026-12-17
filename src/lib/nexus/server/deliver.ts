import "server-only";
import type { PushPayload } from "../message";
import { sendPush, subscriptionsFor } from "./push";
import { postSlackDm, slackIdsFor } from "./slack";

/**
 * Sends messages to members: Web Push to every phone they turned alerts on for,
 * and a Slack DM when SLACK_BOT_TOKEN is set and they have a Slack id. Used by
 * shift alerts and scouting-day notices.
 */

export type Channel = "push" | "slack";

export interface Delivery {
  /** Channels that took the message. */
  channels: Channel[];
  /** Channels we tried. Zero means this member has no phone or Slack to reach. */
  attempted: number;
}

export interface OutMessage {
  memberId: string;
  push: PushPayload;
  slack: string;
  /** How long a push service should hold it for a phone that's off. */
  ttlSeconds: number;
}

/** One Delivery per message, in order. */
export async function deliverMessages(
  messages: OutMessage[],
  members: Map<string, { id: string; via: string }>,
): Promise<Delivery[]> {
  const ids = [...new Set(messages.map((m) => m.memberId))];
  const slackOn = Boolean(process.env.SLACK_BOT_TOKEN);
  const [subs, slackIds] = await Promise.all([
    subscriptionsFor(ids),
    slackOn
      ? slackIdsFor(ids.map((id) => members.get(id)).filter((m): m is { id: string; via: string } => Boolean(m)))
      : Promise.resolve(new Map<string, string>()),
  ]);
  return Promise.all(
    messages.map(async (m): Promise<Delivery> => {
      const channels: Channel[] = [];
      let attempted = 0;
      const mine = subs.filter((s) => s.member_id === m.memberId);
      if (mine.length) {
        attempted++;
        const r = await sendPush(mine, m.push, { ttlSeconds: m.ttlSeconds });
        if (r.sent > 0) channels.push("push");
      }
      const slackId = slackIds.get(m.memberId);
      if (slackId) {
        attempted++;
        if ((await postSlackDm(slackId, m.slack)) === "sent") channels.push("slack");
      }
      return { channels, attempted };
    }),
  );
}
