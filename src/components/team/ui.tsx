"use client";

import { Popover } from "radix-ui";
import type { ReactNode } from "react";
import { Clip } from "@/components/receipts/Clip";
import { useReceipts, type PlayItem } from "@/components/receipts/ReceiptPlayer";
import { PlayBadge, Timecode, TrustDot } from "@/components/receipts/Timecode";
import { HUE, type Hue } from "@/lib/hues";
import type { Trust } from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { ChipView } from "./metric-view";

/**
 * Small building blocks for the team pages. Visual decisions live here so a
 * reskin changes them in one place.
 */

/** A card. */
export function Panel({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("min-w-0 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-soft)]", className)}>
      {children}
    </section>
  );
}

/** A card's title. `hue` adds a small colored mark before it. */
export function PanelTitle({ children, aside, hue }: { children: ReactNode; aside?: ReactNode; hue?: Hue }) {
  return (
    <div className="flex min-h-7 items-start justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[18px] leading-6 font-bold">
        {hue && <span aria-hidden className={cn("h-4 w-1.5 shrink-0 rounded-full", HUE[hue].dot)} />}
        {children}
      </h2>
      {aside}
    </div>
  );
}

/** A colored label pill, like the name on a metric card. */
export function HueLabel({ hue, children, className }: { hue: Hue; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-7 items-center rounded-full px-3 text-[13px] font-semibold", HUE[hue].soft, HUE[hue].ink, className)}>
      {children}
    </span>
  );
}

/** Small grey text: who, when, how many. */
export function Meta({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[13px] text-ink-3", className)}>{children}</p>;
}

/** A label above a row of chips. */
export function ChipsLabel({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-[13px] text-ink-2">{children}</p>;
}

/** The trust dot. Tap it for the reasons. */
export function TrustInfo({ trust, showReason, sample, className }: { trust: Trust | null; showReason?: boolean; sample?: string | null; className?: string }) {
  if (!trust) return null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Trust: ${sample ? sample + ". " : ""}${trust.reasons.join(". ")}`}
          className={cn(
            "-my-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md px-1 text-[13px] text-ink-2 transition-colors hover:bg-raised",
            className,
          )}
        >
          <TrustDot level={trust.level} />
            {sample && <span className="tabular text-[12px] leading-4">{sample}</span>}
          {showReason && <span className="max-w-[16ch] truncate sm:max-w-[28ch]">{trust.reasons[0]}</span>}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={4}
          collisionPadding={12}
          className="z-50 max-w-72 rounded-[14px] border border-line bg-card p-3 text-[13px] shadow-[var(--shadow-float)]"
        >
          <ul className="space-y-1.5">
            {trust.parts.map((p) => (
              <li key={p.kind + p.reason} className="flex items-center gap-2">
                <TrustDot level={p.level} />
                <span>{p.reason}</span>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A big figure. When it has proof, tapping it plays every clip in a row. */
export function Figure({
  value,
  proof,
  label,
  size = "lg",
  hue,
}: {
  value: string;
  proof: PlayItem[];
  label: string;
  size?: "lg" | "md";
  /** Colors the number. */
  hue?: Hue;
}) {
  const { play } = useReceipts();
  const text = cn("figure leading-none", size === "lg" ? "text-[40px]" : "text-[20px]", hue ? HUE[hue].ink : "text-ink");
  if (!proof.length) return <span className={text}>{value}</span>;
  return (
    <button
      type="button"
      onClick={() => play(proof, 0, { all: true })}
      aria-label={`${label}: ${value}. Play the clips`}
      className="-mx-2 -my-1 inline-flex min-h-11 items-center gap-2.5 rounded-[14px] px-2 py-1 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-brand-soft active:scale-[0.97]"
    >
      <span className={text}>{value}</span>
      <PlayBadge className={size === "lg" ? "size-8 [&>svg]:h-3 [&>svg]:w-2.5" : "size-6"} />
    </button>
  );
}

/** A figure as a chip, for tight spaces like the compare grid. */
export function FigureChip({ value, proof, className }: { value: string; proof: PlayItem[]; className?: string }) {
  const { play } = useReceipts();
  return (
    <Timecode
      disabled={!proof.length}
      muted={!proof.length}
      onClick={() => play(proof, 0, { all: true })}
      className={cn("h-11 text-[15px]", className)}
    >
      {value}
    </Timecode>
  );
}

/** A row of Timecode chips. Scrolls sideways on phones, wraps on wide screens. */
export function ChipRow({ chips, items, className }: { chips: ChipView[]; items: PlayItem[]; className?: string }) {
  if (!chips.length) return null;
  return (
    <div
      className={cn(
        "-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0",
        className,
      )}
    >
      {chips.map((c) => (
        <Clip key={c.key} items={items} start={c.start} matchKey={c.matchKey} t={c.t} note={c.note} muted={c.muted} className="h-11" />
      ))}
    </div>
  );
}

/** Label and value on one line, for pit answers and small facts. */
export function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-[14px] text-ink-2">{label}</dt>
      <dd className="text-right text-[15px] font-semibold">{children}</dd>
    </div>
  );
}

/** A number with its label above, for EPA, OPR and the like: a tile tinted in `hue`. */
export function Stat({ label, value, note, hue = "neutral" }: { label: string; value: string; note?: string; hue?: Hue }) {
  const h = HUE[hue];
  return (
    <div className={cn("min-w-0 rounded-[14px] px-2 py-3 min-[380px]:px-3.5", h.soft)}>
      <p className={cn("text-[13px] font-semibold", h.ink)}>{label}</p>
      <p className="figure mt-1 text-[22px] leading-8 text-ink min-[380px]:text-[28px]">{value}</p>
      {note && <p className="mt-0.5 text-[12px] text-ink-2">{note}</p>}
    </div>
  );
}

/** A station as a pill in its alliance color: "Blue 2". */
export function StationChip({ station, children, className }: { station: string; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-full px-2.5 font-sans text-[13px] font-semibold",
        station.startsWith("red") ? "bg-red-soft text-red-ink" : "bg-blue-soft text-blue-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Alliance-colored station text. */
export function StationText({ station, children }: { station: string; children: ReactNode }) {
  return <span className={cn("font-semibold", station.startsWith("red") ? "text-red-ink" : "text-blue-ink")}>{children}</span>;
}

/** A small status tag: flagged, discarded, the kind of a note. */
export function Tag({ tone = "neutral", children }: { tone?: Hue; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold", HUE[tone].soft, HUE[tone].ink)}>
      {children}
    </span>
  );
}
