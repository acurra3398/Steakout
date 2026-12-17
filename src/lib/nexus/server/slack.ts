import "server-only";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/server/admin";

/**
 * Optional Slack DMs. They only run when SLACK_BOT_TOKEN is set and the member
 * signed in with Slack; everything else skips quietly. Push and the in-app
 * banner are the main alert paths.
 */

const USER_ID_CLAIM = "https://slack.com/user_id";
const SLACK_ID = /^[UW][A-Z0-9]{2,30}$/;

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/**
 * The Slack user id (U…) behind a Supabase user, or null. Read only from the
 * Slack identity's data (the OIDC sub and Slack's user_id claim), never from
 * user_metadata, which users can edit.
 */
export function slackUserIdOf(user: Pick<User, "identities">): string | null {
  const identity = user.identities?.find((i) => i.provider === "slack_oidc");
  if (!identity) return null;
  const data: Record<string, unknown> = identity.identity_data ?? {};
  const claims = (data.custom_claims ?? {}) as Record<string, unknown>;
  for (const v of [claims[USER_ID_CLAIM], data[USER_ID_CLAIM], data.sub, data.provider_id, identity.id]) {
    const s = str(v);
    if (s && SLACK_ID.test(s)) return s;
  }
  return null;
}

/** Remember a member's Slack id for DMs. Never throws: joining must not fail over this. */
export async function rememberSlackUser(user: Pick<User, "id" | "identities">): Promise<string | null> {
  const slackId = slackUserIdOf(user);
  if (!slackId) return null;
  try {
    const { error } = await supabaseAdmin()
      .from("slack_users")
      .upsert({ member_id: user.id, slack_user_id: slackId, updated_at: Date.now() }, { onConflict: "member_id" });
    if (error) console.warn("Couldn't save a Slack user id:", error.message);
  } catch (e) {
    console.warn("Couldn't save a Slack user id:", e instanceof Error ? e.message : e);
  }
  return slackId;
}

/**
 * Slack ids for these members. Members who joined with Slack before ids were
 * saved get looked up from their sign-in once and saved.
 */
export async function slackIdsFor(members: { id: string; via: string }[]): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (!members.length) return ids;
  const sb = supabaseAdmin();
  const { data, error } = await sb
    .from("slack_users")
    .select("member_id, slack_user_id")
    .in(
      "member_id",
      members.map((m) => m.id),
    );
  if (error) {
    console.warn("Couldn't read Slack ids:", error.message);
    return ids;
  }
  for (const row of data ?? []) ids.set(row.member_id as string, row.slack_user_id as string);
  for (const m of members) {
    if (ids.has(m.id) || m.via !== "slack") continue;
    const { data: found } = await sb.auth.admin.getUserById(m.id).catch(() => ({ data: { user: null } }));
    const id = found.user ? await rememberSlackUser(found.user) : null;
    if (id) ids.set(m.id, id);
  }
  return ids;
}

/** Send a DM from the Steakout bot. "off" when there's no bot token. */
export async function postSlackDm(slackUserId: string, text: string): Promise<"sent" | "failed" | "off"> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) return "off";
  try {
    const res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ channel: slackUserId, text, unfurl_links: false, unfurl_media: false }),
      signal: AbortSignal.timeout(5_000),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (body.ok) return "sent";
    // Slack's error codes (not_in_channel, invalid_auth...) name no secrets.
    console.warn("Slack DM failed:", body.error ?? `HTTP ${res.status}`);
    return "failed";
  } catch {
    console.warn("Slack DM failed: couldn't reach Slack");
    return "failed";
  }
}
