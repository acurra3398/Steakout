"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { HUE, metricHue } from "@/lib/hues";
import { cn } from "@/lib/utils";
import type { MetricView } from "./metric-view";
import { ChipRow, ChipsLabel, Figure, HueLabel, Meta, Panel, TrustInfo } from "./ui";

/** One metric: the figure (tap to play it all), its sample and trust, and the clips behind it. */
export function MetricCard({ view }: { view: MetricView }) {
  const hue = metricHue(view.def);
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3">
        <HueLabel hue={hue}>{view.def.label}</HueLabel>
        <TrustInfo trust={view.trust} showReason />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Figure value={view.value} proof={view.proof} label={view.def.label} hue={hue} />
        <span className="tabular text-[14px] font-medium text-ink-2">{view.sub}</span>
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
        <span className={cn("figure w-16 shrink-0 text-right text-[20px]", HUE[metricHue(view.def)].ink)}>{view.value}</span>
        <TrustInfo trust={view.trust} />
      </div>
      {open && (
        <div className="pb-4 pl-7">
          {view.proof.length > 0 && <Figure value={view.value} proof={view.proof} label={view.def.label} size="md" hue={metricHue(view.def)} />}
          {view.detail && <Meta className="tabular mt-1">{view.detail}</Meta>}
          <MetricChips view={view} />
        </div>
      )}
    </li>
  );
}
