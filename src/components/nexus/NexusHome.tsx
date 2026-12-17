"use client";

import { useNexus } from "@/lib/nexus/client";
import { useNow } from "@/lib/hooks";
import { AlertsPrompt } from "./PushControls";
import { asOf, NexusCard, NexusLink } from "./parts";

/**
 * Home: "Now queuing Q40" with a link to frc.nexus, and the alerts prompt.
 * Shows only when Nexus has this event. Readable offline from the last status.
 */
export function NexusHome() {
  const { config, data } = useNexus();
  const now = useNow();
  const status = data?.status;
  if (!config || !status || (!status.matches.length && !status.nowQueuing)) return null;

  return (
    <>
      <NexusCard className="flex items-center justify-between gap-4 py-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-brand-ink">
            <span aria-hidden className="size-2 rounded-full bg-brand" />
            Now queuing
          </p>
          <p className="figure mt-1.5 text-[26px] leading-none">{status.nowQueuingShort ?? "Nothing yet"}</p>
        </div>
        <p className="tabular shrink-0 text-right text-[13px] text-ink-2">
          <NexusLink eventKey={status.eventKey} />
          <br />
          {asOf(status.dataAsOf, now)}
        </p>
      </NexusCard>
      {config.on && <AlertsPrompt headsUpMin={config.headsUpMin} />}
    </>
  );
}
