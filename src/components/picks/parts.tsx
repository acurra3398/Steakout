"use client";

/**
 * The pick list's small visual pieces, kept here so a reskin changes them in one
 * place. Tokens and shared components only.
 */
import { Check, GripHorizontal, Plus } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { TrustDot } from "@/components/receipts/Timecode";
import { game } from "@/game";
import type { MetricDef } from "@/game/types";
import { pct } from "@/lib/format";
import type { MetricSummary, TeamStats, TrustLevel } from "@/lib/stats";
import { cn } from "@/lib/utils";

/** The game's headline metrics: the pick list's stat columns. */
export const HEADLINE: MetricDef[] = game.metrics.filter((m) => m.headline);

const one = (x: number) => (Math.round(x * 10) / 10).toFixed(1);

/** A metric's summary as text: "18.2", "80%", "3". */
export function metricText(s: MetricSummary | undefined): string {
  if (!s || s.n === 0) return "–";
  switch (s.summary) {
    case "average":
      return s.mean == null ? "–" : `${one(s.mean)}${s.unit ? ` ${s.unit}` : ""}`;
    case "rate":
      return pct(s.rate);
    case "best":
      return s.best == null ? "–" : String(s.best);
  }
}

export function epaText(epa: number | null | undefined): string {
  return epa == null ? "–" : one(epa);
}

export interface StatCell {
  id: string;
  label: string;
  value: string;
  trust: TrustLevel | null;
}

/** EPA first, then each headline metric with its trust level. */
export function statCells(stats: TeamStats | undefined, epa: number | null | undefined): StatCell[] {
  return [
    { id: "epa", label: "EPA", value: epaText(epa), trust: null },
    ...HEADLINE.map((m) => {
      const s = stats?.metrics[m.id];
      return {
        id: m.id,
        label: m.label,
        value: metricText(s),
        trust: s && s.n > 0 ? (stats?.trust[m.id]?.level ?? null) : null,
      };
    }),
  ];
}

/** Phone: one line of stats. Whatever doesn't fit wraps out of sight. */
export function StatLine({ cells, scouted }: { cells: StatCell[]; scouted: boolean }) {
  return (
    <p className="tabular mt-1 flex h-[18px] flex-wrap items-center gap-x-3 overflow-hidden text-[13px] leading-[18px] text-ink-2">
      {(scouted ? cells : cells.slice(0, 1)).map((c) => (
        <span key={c.id} className="inline-flex items-center gap-1 whitespace-nowrap">
          {c.label} <span className="font-semibold text-ink">{c.value}</span>
          {c.trust && <TrustDot level={c.trust} />}
        </span>
      ))}
      {!scouted && <span className="whitespace-nowrap text-ink-3">Not scouted yet</span>}
    </p>
  );
}

/** Wide screens: the same stats as aligned columns. */
export function StatColumns({ cells }: { cells: StatCell[] }) {
  return (
    <div className="tabular hidden shrink-0 items-center text-[14px] xl:flex">
      {cells.map((c) => (
        <span key={c.id} className="flex w-[84px] items-center justify-end gap-1.5">
          {c.value}
          {c.trust ? <TrustDot level={c.trust} /> : <span className="size-2" />}
        </span>
      ))}
    </div>
  );
}

export function StatColumnHeads() {
  return (
    <div className="hidden shrink-0 text-[13px] leading-4 text-ink-3 xl:flex">
      {statCells(undefined, null).map((c) => (
        <span key={c.id} className="w-[84px] pr-3.5 text-right">
          {c.label}
        </span>
      ))}
    </div>
  );
}

/** The left cell of a ranked row: its place, and the drag handle. */
export function RankHandle({
  position,
  movable,
  className,
  ...props
}: ComponentProps<"button"> & { position: number; movable: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "flex w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[12px] text-ink-2 select-none [-webkit-touch-callout:none]",
        movable ? "cursor-grab touch-none active:cursor-grabbing" : "cursor-default",
        className,
      )}
      {...props}
    >
      <span className="figure flex h-8 min-w-8 items-center justify-center rounded-[10px] bg-area-soft px-1 text-[16px] leading-none text-area-ink">{position}</span>
      {movable && <GripHorizontal className="size-4 text-ink-3" strokeWidth={1.5} aria-hidden />}
    </button>
  );
}

/** The left cell of a team that isn't ranked: add it to the bottom. */
export function AddButton(props: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="flex w-11 shrink-0 cursor-grab touch-none flex-col items-center justify-center rounded-[12px] text-area-ink select-none active:cursor-grabbing transition-colors hover:bg-area-soft disabled:opacity-40"
      {...props}
    >
      <span className="flex size-8 items-center justify-center rounded-full bg-area-soft">
        <Plus className="size-[18px]" strokeWidth={2.25} aria-hidden />
      </span>
      {!props.disabled && <GripHorizontal className="size-4 text-ink-3" aria-hidden />}
    </button>
  );
}

/** Cross off: another alliance picked this team. */
export function PickedBox({ on, ...props }: ComponentProps<"button"> & { on: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className="flex size-11 shrink-0 items-center justify-center self-center rounded-[12px] transition-colors hover:bg-raised active:scale-[0.97]"
      {...props}
    >
      <span
        className={cn(
          "flex size-6 items-center justify-center rounded-md border transition-colors",
          on ? "border-ink-2 bg-ink-2 text-card" : "border-line-strong bg-card",
        )}
      >
        {on && <Check className="size-4" strokeWidth={2} aria-hidden />}
      </span>
    </button>
  );
}

/** A card for the page's states: empty list, locked, no event. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-soft)]", className)}>{children}</section>
  );
}

/** The list itself: rows separated by hairlines. */
export function ListFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ol aria-label={label} className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)]">
      {children}
    </ol>
  );
}

export function Badge({ tone, children }: { tone: "bad" | "brand" | "muted"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[12px] leading-none font-semibold whitespace-nowrap",
        tone === "bad" && "bg-bad-soft text-bad-ink",
        tone === "brand" && "bg-brand-soft text-brand-ink",
        tone === "muted" && "bg-raised text-ink-2",
      )}
    >
      {children}
    </span>
  );
}
