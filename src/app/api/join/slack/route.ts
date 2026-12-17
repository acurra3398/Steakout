import { HttpError, requireUser, route } from "@/lib/server/auth";
import { joinMember, slackProfile } from "@/lib/server/members";
import { rememberSlackUser } from "@/lib/nexus/server/slack";

/**
 * Join the team after signing in with Slack. Only people in 686's Slack workspace
 * (SLACK_TEAM_ID) get in. Answers { member } or { error }.
 */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  const slack = slackProfile(user);
  if (!slack) throw new HttpError(403, "Sign in with Slack first");

  const teamId = process.env.SLACK_TEAM_ID;
  if (!teamId) throw new HttpError(503, "Slack sign-in isn't set up yet");
  if (slack.teamId !== teamId) throw new HttpError(403, "That Slack account isn't in 686's workspace");

  const member = await joinMember({ id: user.id, name: slack.name, via: "slack", avatarUrl: slack.avatarUrl });
  // For optional Slack DM alerts. Never throws, so it can't stop anyone joining.
  await rememberSlackUser(user);
  return Response.json({ member });
});
