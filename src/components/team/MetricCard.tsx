"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { MetricView } from "./metric-view";
import { ChipRow, ChipsLabel, Figure, Meta, Panel, TrustInfo } from "./ui";

/** One metric: the figure (tap to play it all), its sample and trust, and the clips behind it. */
export function MetricCard({ view }: { view: MetricView }) {
  return (
    <Panel>
      <div className="flex items-start justify-between gap-3">
        <p className="pt-0.5 text-[13px] text-ink-3">{view.def.label}</p>
        <TrustInfo trust={view.trust} showReason />
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Figure value={view.value} proof={view.proof} label={view.def.label} />
        <span className="tabular text-[13px] text-ink-2">{view.sub}</span>
      </div>
      {view.detail && <Meta className="tabular mt-2">{view.detail}</Meta>}
      <MetricChips view={view} />
    </Panel>
  );
}

function MetricChips({ view }: { view: MetricView }) {
  const g = view.group;
  if (!g) return null;
  return (
    <>
      <ChipsLabel>{g.title}</ChipsLabel>
      <ChipRow chips={g.chips} items={g.items} />
    </>
  );
}

/** A compact metric row that opens to show its clips. For the metrics that aren't headline ones. */
export function MetricRow({ view }: { view: MetricView }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-t border-line first:border-t-0">
      <div className="flex min-h-14 items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-2 text-left"
        >
          <ChevronDown
            className={cn("size-[18px] shrink-0 text-ink-3 transition-transform duration-150", open && "rotate-180")}
            strokeWidth={1.5}
          />
          <span className="min-w-0 flex-1 py-2">
            <span className="block text-[15px] leading-5">{view.def.label}</span>
            <span className="tabular block text-[13px] text-ink-3">{view.sub}</span>
          </span>
        </button>
        <span className="tabular w-16 shrink-0 text-right text-[17px] font-medium">{view.value}</span>
        <TrustInfo trust={view.trust} />
      </div>
      {open && (
        <div className="pb-4 pl-7">
          {view.proof.length > 0 && <Figure value={view.value} proof={view.proof} label={view.def.label} size="md" />}
          {view.detail && <Meta className="tabular mt-1">{view.detail}</Meta>}
          <MetricChips view={view} />
        </div>
      )}
    </li>
  );
}
