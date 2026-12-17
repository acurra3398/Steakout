"use client";

import { NexusLink } from "@/components/nexus/parts";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { relTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AllianceFollow } from "./useAllianceFollow";

/**
 * One line over the pick list: whether this phone is following alliance
 * selection, where from, and the switch to stop it.
 */
export function AllianceStatus({ follow, nexusKey, now }: { follow: AllianceFollow; nexusKey: string | null; now: number }) {
  const { on, online, stored, demo } = follow;
  if (!follow.relevant && !demo) return null;

  const seated = follow.seats.size;
  const source = stored?.source;
  let title: React.ReactNode;
  let detail: string;
  if (!on) {
    title = "Not following alliance selection";
    detail = "Turn on to cross off teams as alliances pick them";
  } else if (!online && !demo) {
    title = "Offline";
    detail = "Following alliance selection again when you're back online";
  } else if (source) {
    title = (
      <>
        Following alliance selection live, from{" "}
        {source === "nexus" && nexusKey ? <NexusLink eventKey={nexusKey} /> : source === "nexus" ? "Nexus" : "TBA"}
      </>
    );
    detail = `${seated} ${seated === 1 ? "team" : "teams"} on alliances · checked ${relTime(stored.checkedAt, now)}`;
  } else {
    title = "Watching for alliance selection";
    detail = "Nothing on Nexus or TBA yet. Checks every 10 seconds";
  }

  const live = on && (online || !!demo) && !!source;
  return (
    <section
      aria-label="Alliance selection"
      className="mb-4 rounded-[var(--radius-card)] border border-line bg-card px-4 py-2.5 shadow-[var(--shadow-soft)]"
    >
      <div className="flex items-center gap-3">
        <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", live ? "bg-good" : on ? "bg-ink-3" : "bg-line-strong")} />
        <div className="min-w-0 flex-1 py-0.5">
          <p className="text-[14px] leading-5 font-semibold">{title}</p>
          <p className="tabular text-[13px] leading-5 text-ink-3">{detail}</p>
        </div>
        <label className="flex min-h-11 shrink-0 items-center gap-2 text-[13px] text-ink-2">
          <span className="hidden sm:inline">Follow live</span>
          <Switch checked={on} onCheckedChange={follow.setOn} aria-label="Follow alliance selection live" />
        </label>
      </div>
      {demo && (
        <div className="mt-1 mb-1 pl-5.5">
          <Button variant="secondary" size="sm" onClick={demo.toggle}>
            {demo.running ? "Stop the demo selection" : "Run a demo selection"}
          </Button>
        </div>
      )}
    </section>
  );
}
