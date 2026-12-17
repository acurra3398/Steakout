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
          <p className="text-[13px] text-ink-3">Now queuing</p>
          <p className="tabular mt-1 font-mono text-[17px]">{status.nowQueuingShort ?? "Nothing yet"}</p>
        </div>
        <p className="tabular shrink-0 text-right text-[13px] text-ink-3">
          <NexusLink eventKey={status.eventKey} />
          <br />
          {asOf(status.dataAsOf, now)}
        </p>
      </NexusCard>
      {config.on && <AlertsPrompt headsUpMin={config.headsUpMin} />}
    </>
  );
}
