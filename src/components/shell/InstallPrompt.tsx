"use client";

import { Share, SquarePlus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

type Platform = "ios" | "android" | "desktop";
export type DeviceEnv = { platform: Platform; standalone: boolean };

let cachedEnv: DeviceEnv | null = null;
const noSubscribe = () => () => {};

function detect(): DeviceEnv {
  if (cachedEnv) return cachedEnv;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  cachedEnv = { platform: ios ? "ios" : android ? "android" : "desktop", standalone };
  return cachedEnv;
}

/** Phone or not, and whether it's running from the home screen. Null on the server. */
export function useDeviceEnv(): DeviceEnv | null {
  // Device facts never change while the page is open; read them without an effect.
  return useSyncExternalStore(noSubscribe, detect, () => null);
}

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

/** Android Chrome's own install prompt, when it offers one. */
export function useInstallEvent(): InstallPromptEvent | null {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  return event;
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-ink">
        {n}
      </span>
      <span className="pt-0.5 leading-6">{children}</span>
    </li>
  );
}

/** How to add Steakout to this phone's home screen. */
export function InstallSteps({ env, installEvent }: { env: DeviceEnv; installEvent: InstallPromptEvent | null }) {
  if (env.platform === "ios") {
    return (
      <ol className="mt-4 space-y-3 text-[15px]">
        <Step n={1}>
          Tap <Share className="inline size-[18px] align-[-3px] text-ink-2" strokeWidth={1.75} aria-label="Share" /> Share. In Safari it can be
          under the ••• button
        </Step>
        <Step n={2}>
          Choose <SquarePlus className="inline size-[18px] align-[-3px] text-ink-2" strokeWidth={1.75} /> Add to Home Screen. Tap More if you
          don&rsquo;t see it
        </Step>
        <Step n={3}>Tap Add, then open Steakout from your home screen</Step>
      </ol>
    );
  }
  if (installEvent) {
    return (
      <Button className="mt-4 w-full" size="lg" onClick={() => void installEvent.prompt()}>
        Install Steakout
      </Button>
    );
  }
  return <p className="mt-4 text-[15px]">Open your browser menu and choose Install app or Add to Home screen.</p>;
}

const DISMISS_KEY = "steakout.installDismissedAt";
const DISMISS_MS = 3 * 24 * 60 * 60 * 1000;
const dismissListeners = new Set<() => void>();

function readDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && Date.now() - at < DISMISS_MS;
  } catch {
    return false;
  }
}

function dismiss() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    /* private mode: it just comes back next visit */
  }
  dismissListeners.forEach((l) => l());
}

const subscribeDismissed = (l: () => void) => {
  dismissListeners.add(l);
  return () => dismissListeners.delete(l);
};

/**
 * Inside the app: on a phone that's still in the browser, ask once to add Steakout to the home
 * screen. Offline scouting, alerts and full-screen use all need the home-screen app.
 * "Not now" hides it for three days.
 */
export function InstallSheet() {
  const env = useDeviceEnv();
  const installEvent = useInstallEvent();
  const dismissed = useSyncExternalStore(subscribeDismissed, readDismissed, () => true);

  if (!env || env.platform === "desktop" || env.standalone || dismissed) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-ink/40" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <div className="pb-safe w-full rounded-t-[24px] bg-card px-5 pt-5 shadow-[var(--shadow-float)]">
        <h2 id="install-title" className="text-[20px] leading-7 font-bold">
          Add Steakout to your home screen
        </h2>
        <p className="mt-1 text-[14px] text-ink-2">
          The home-screen app works with no signal, sends match alerts and opens full screen. The browser keeps a
          separate copy, so scout from the app.
        </p>
        <InstallSteps env={env} installEvent={installEvent} />
        <button
          type="button"
          className="mt-4 mb-4 min-h-11 w-full rounded-xl text-[15px] font-semibold text-ink-2 hover:bg-raised"
          onClick={dismiss}
        >
          Not now
        </button>
      </div>
    </div>
  );
}
