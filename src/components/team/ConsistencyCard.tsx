"use client";

import { useReceipts } from "@/components/receipts/ReceiptPlayer";
import { matchLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatNumber, type ConsistencyView } from "./metric-view";
import { Meta, Panel, PanelTitle } from "./ui";

/** Steady, swingy or all over the place, with one bar per match. Tap a bar to watch that match. */
export function ConsistencyCard({ view }: { view: ConsistencyView }) {
  return (
    <Panel>
      <PanelTitle aside={<span className="text-[15px] font-medium">{view.label ?? "Too early"}</span>}>Consistency</PanelTitle>
      <p className="tabular mt-1 text-[14px] text-ink-2">{view.sentence}</p>
      {view.bars.length > 0 && <MatchBars view={view} />}
    </Panel>
  );
}

function MatchBars({ view }: { view: ConsistencyView }) {
  const { play } = useReceipts();
  return (
    <div className="mt-4">
      <div className="flex h-24 items-end gap-1" role="list" aria-label={`${view.metricLabel} by match`}>
        {view.bars.map((b) => (
          <button
            key={b.matchKey}
            type="button"
            role="listitem"
            onClick={() => play(view.items, b.start, { all: true })}
            aria-label={`${matchLabel(b.matchKey)}: ${formatNumber(b.value)}. Play`}
            className="group flex h-full max-w-8 min-w-0 flex-1 items-end rounded-sm transition-colors hover:bg-raised"
          >
            <span
              className={cn("block w-full rounded-sm bg-ink-3/50 group-hover:bg-ink-3", b.muted && "bg-ink-3/25")}
              style={{ height: `${Math.max(4, b.height * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-1">
        {view.bars.map((b) => (
          <span key={b.matchKey} className="tabular max-w-8 min-w-0 flex-1 truncate text-center font-mono text-[10px] text-ink-3">
            {matchLabel(b.matchKey).replace(/^Q/, "")}
          </span>
        ))}
      </div>
      <Meta className="mt-2">Match by match. Tap a bar to watch it</Meta>
    </div>
  );
}
