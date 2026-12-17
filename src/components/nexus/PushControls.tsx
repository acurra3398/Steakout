"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePref } from "@/lib/prefs";
import { usePush, type PushState } from "@/lib/nexus/push-client";
import { NexusCard } from "./parts";

/** What to say about alerts on this phone, per state. */
export const PUSH_COPY: Record<Exclude<PushState, "loading">, string> = {
  on: "Alerts are on for this phone.",
  off: "Alerts are off for this phone.",
  denied: "Alerts are blocked for Steakout. Turn them on in your phone's Settings, under Notifications.",
  "ios-browser":
    "On iPhone, alerts only work in the home-screen app, on iOS 16.4 or later. In Safari, tap Share, then Add to Home Screen, and open Steakout from there.",
  unsupported: "This browser can't get alerts. The banner at the bottom of the app still tells you when to go.",
};

async function turnOn(enable: () => Promise<void>) {
  try {
    await enable();
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Couldn't turn on alerts. Try again");
  }
}

/** Home: asks once to turn on alerts, or explains why this phone can't. Dismissable. */
export function AlertsPrompt({ headsUpMin }: { headsUpMin: number }) {
  const push = usePush();
  const [dismissed, setDismissed] = usePref("nexus:alertsPromptDismissed", false);
  if (dismissed || push.state === "loading" || push.state === "on" || push.state === "unsupported") return null;

  const title =
    push.state === "off"
      ? "Get a heads-up before your shift"
      : push.state === "ios-browser"
        ? "Alerts need the home-screen app"
        : "Alerts are blocked";
  const body =
    push.state === "off"
      ? `Steakout can alert this phone about ${headsUpMin} min before each of your scouting shifts.`
      : PUSH_COPY[push.state];

  return (
    <NexusCard>
      <h2 className="text-[18px] leading-6 font-bold">{title}</h2>
      <p className="mt-1 text-[14px] text-ink-2">{body}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {push.state === "off" && (
          <Button size="lg" disabled={push.busy} onClick={() => void turnOn(push.enable)}>
            {push.busy ? "Turning on" : "Turn on alerts"}
          </Button>
        )}
        <Button size="lg" variant="ghost" onClick={() => setDismissed(true)}>
          Not now
        </Button>
      </div>
    </NexusCard>
  );
}

/** Head scout settings: this phone's alerts, on or off. */
export function PushToggle() {
  const push = usePush();
  if (push.state === "loading") return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 flex-1 text-[14px] text-ink-2">{PUSH_COPY[push.state]}</p>
      {push.state === "off" && (
        <Button variant="secondary" disabled={push.busy} onClick={() => void turnOn(push.enable)}>
          Turn on alerts
        </Button>
      )}
      {push.state === "on" && (
        <Button variant="ghost" disabled={push.busy} onClick={() => void push.disable()}>
          Turn off
        </Button>
      )}
    </div>
  );
}
