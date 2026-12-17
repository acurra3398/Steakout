"use client";

import { useCallback, useEffect, useState } from "react";
import { isDemo } from "@/lib/demo";
import { authHeader } from "@/lib/supabase";

/**
 * Web Push on this phone. Turning it on must start from a tap (browsers, and
 * iPhones especially, refuse a permission prompt that doesn't). On iPhone it only
 * works in the home-screen app on iOS 16.4 or later; Safari tabs can't get push.
 */

export type PushState =
  | "loading"
  /** Alerts reach this phone. */
  | "on"
  /** Can be turned on with a tap. */
  | "off"
  /** The person said no; only the phone's settings can undo that. */
  | "denied"
  /** iPhone or iPad in Safari: add to the home screen first. */
  | "ios-browser"
  /** This browser can't, or the server has no VAPID key. */
  | "unsupported";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac with touch.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** What this phone can do, before asking for anything. */
export function pushSupport(): Exclude<PushState, "loading" | "on" | "off"> | "ok" {
  if (typeof window === "undefined") return "unsupported";
  if (isIos() && !isStandalone()) return "ios-browser";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return isIos() ? "ios-browser" : "unsupported";
  }
  if (!VAPID_PUBLIC_KEY || isDemo()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "ok";
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  // The service worker only exists in production builds; don't wait forever in dev.
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return null;
  return reg.active ? reg : await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function send(method: "POST" | "DELETE", body: unknown) {
  const res = await fetch("/api/push/subscribe", {
    method,
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error ?? "Couldn't reach the server. Try again with signal");
  }
}

export async function currentPushState(): Promise<PushState> {
  const support = pushSupport();
  if (support !== "ok") return support;
  const reg = await registration();
  if (!reg) return "unsupported";
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Call from a tap. Asks for permission, subscribes, and tells the server. */
export async function enablePush(): Promise<PushState> {
  const support = pushSupport();
  if (support !== "ok") return support;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await registration();
  if (!reg) throw new Error("Alerts need the installed app. Reload Steakout and try again");
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  await send("POST", sub.toJSON());
  return "on";
}

export async function disablePush(): Promise<PushState> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await send("DELETE", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  return "off";
}

/** This phone's push state, with on/off actions. */
export function usePush() {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void currentPushState()
      .catch((): PushState => "unsupported")
      .then((s) => !cancelled && setState(s));
    return () => {
      cancelled = true;
    };
  }, []);

  const run = useCallback(async (fn: () => Promise<PushState>) => {
    setBusy(true);
    try {
      setState(await fn());
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    state,
    busy,
    enable: () => run(enablePush),
    disable: () => run(disablePush),
  };
}
