"use client";

import { Popover } from "radix-ui";
import type { ReactNode } from "react";
import { Clip } from "@/components/receipts/Clip";
import { useReceipts, type PlayItem } from "@/components/receipts/ReceiptPlayer";
import { Timecode, TrustDot } from "@/components/receipts/Timecode";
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

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-7 items-start justify-between gap-3">
      <h2 className="text-[17px] leading-6 font-medium">{children}</h2>
      {aside}
    </div>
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
export function TrustInfo({ trust, showReason, className }: { trust: Trust | null; showReason?: boolean; className?: string }) {
  if (!trust) return null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Trust: ${trust.reasons.join(". ")}`}
          className={cn(
            "-my-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md px-1 text-[13px] text-ink-2 transition-colors hover:bg-raised",
            className,
          )}
        >
          <TrustDot level={trust.level} />
          {showReason && <span className="max-w-[16ch] truncate sm:max-w-[28ch]">{trust.reasons[0]}</span>}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={4}
          collisionPadding={12}
          className="z-50 max-w-72 rounded-[10px] border border-line bg-card p-3 text-[13px] shadow-[var(--shadow-soft)]"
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

/** The play mark from the Timecode chip, for figures that play their proof. */
function PlayMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 10" aria-hidden className={cn("h-3 w-2.5 shrink-0 fill-tally", className)}>
      <path d="M0 0 L8 5 L0 10 Z" />
    </svg>
  );
}

/** A big figure. When it has proof, tapping it plays every clip in a row. */
export function Figure({
  value,
  proof,
  label,
  size = "lg",
}: {
  value: string;
  proof: PlayItem[];
  label: string;
  size?: "lg" | "md";
}) {
  const { play } = useReceipts();
  const text = cn("tabular leading-none font-medium", size === "lg" ? "text-[28px]" : "text-[17px]");
  if (!proof.length) return <span className={text}>{value}</span>;
  return (
    <button
      type="button"
      onClick={() => play(proof, 0, { all: true })}
      aria-label={`${label}: ${value}. Play the clips`}
      className="-mx-2 -my-1 inline-flex min-h-11 items-center gap-2 rounded-md px-2 py-1 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-raised active:scale-[0.97]"
    >
      <span className={text}>{value}</span>
      <PlayMark />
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
      <dt className="text-[14px] text-ink-3">{label}</dt>
      <dd className="text-right text-[15px]">{children}</dd>
    </div>
  );
}

/** A number with its label above, for EPA, OPR and the like. */
export function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="tabular mt-1 text-[22px] leading-7 font-medium">{value}</p>
      {note && <p className="mt-0.5 text-[12px] text-ink-3">{note}</p>}
    </div>
  );
}

/** Alliance-colored station text. */
export function StationText({ station, children }: { station: string; children: ReactNode }) {
  return <span className={station.startsWith("red") ? "text-red-ink" : "text-blue-ink"}>{children}</span>;
}

/** A small status tag: flagged, discarded, the kind of a note. */
export function Tag({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "bad" | "good"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-md px-2 text-[12px]",
        tone === "neutral" && "bg-raised text-ink-2",
        tone === "warn" && "bg-warn-soft text-warn-ink",
        tone === "bad" && "bg-bad-soft text-bad-ink",
        tone === "good" && "bg-good-soft text-good-ink",
      )}
    >
      {children}
    </span>
  );
}
