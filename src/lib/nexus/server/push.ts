import "server-only";
import webpush from "web-push";
import { supabaseAdmin } from "@/lib/server/admin";
import type { PushPayload } from "../message";

/**
 * Web Push with VAPID. The private key (VAPID_PRIVATE_KEY) stays on the server.
 * On iPhone, push reaches only the home-screen app, on iOS 16.4 or later.
 */

export interface SubscriptionRow {
  endpoint: string;
  member_id: string;
  p256dh: string;
  auth: string;
}

function vapid() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export const pushConfigured = () => vapid() != null;

export async function subscriptionsFor(memberIds: string[]): Promise<SubscriptionRow[]> {
  if (!memberIds.length) return [];
  const { data, error } = await supabaseAdmin()
    .from("push_subscriptions")
    .select("endpoint, member_id, p256dh, auth")
    .in("member_id", memberIds);
  if (error) {
    console.warn("Couldn't read push subscriptions:", error.message);
    return [];
  }
  return (data ?? []) as SubscriptionRow[];
}

export async function saveSubscription(memberId: string, sub: { endpoint: string; p256dh: string; auth: string }) {
  const now = Date.now();
  const { error } = await supabaseAdmin().from("push_subscriptions").upsert(
    { endpoint: sub.endpoint, member_id: memberId, p256dh: sub.p256dh, auth: sub.auth, created_at: now, updated_at: now },
    { onConflict: "endpoint" },
  );
  if (error) throw new Error(`Saving a push subscription failed: ${error.message}`);
}

export async function deleteSubscription(memberId: string, endpoint: string) {
  const { error } = await supabaseAdmin()
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", endpoint)
    .eq("member_id", memberId);
  if (error) throw new Error(`Removing a push subscription failed: ${error.message}`);
}

/**
 * Send one message to each subscription. Subscriptions the push service says are
 * gone (404, 410) are deleted. Endpoints are never logged.
 */
export async function sendPush(
  subs: SubscriptionRow[],
  payload: PushPayload,
  opts: { ttlSeconds?: number } = {},
): Promise<{ sent: number; failed: number }> {
  const keys = vapid();
  if (!keys || !subs.length) return { sent: 0, failed: 0 };
  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  const gone: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          vapidDetails: keys,
          TTL: Math.max(60, Math.round(opts.ttlSeconds ?? 30 * 60)),
          urgency: "high",
          contentEncoding: "aes128gcm",
          timeout: 8_000,
        });
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.endpoint);
        else console.warn("Push failed:", code ?? (e instanceof Error ? e.name : "error"));
      }
    }),
  );
  if (gone.length) {
    const { error } = await supabaseAdmin().from("push_subscriptions").delete().in("endpoint", gone);
    if (error) console.warn("Couldn't remove expired push subscriptions:", error.message);
  }
  return { sent, failed };
}
