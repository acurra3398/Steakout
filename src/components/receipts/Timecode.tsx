"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** The round play badge: the mark that says "tap to watch". */
export function PlayBadge({ muted, className }: { muted?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full",
        muted ? "bg-ink-3/25" : "bg-brand-fill shadow-[inset_0_-1px_0_rgb(0_0_0/0.18)]",
        className,
      )}
    >
      <svg viewBox="0 0 8 10" className={cn("ml-[1.5px] h-[9px] w-[7px]", muted ? "fill-ink-3" : "fill-white")}>
        <path d="M0 0 L8 5 L0 10 Z" />
      </svg>
    </span>
  );
}

/**
 * The signature: a timecode chip like "Q14 · 1:52". Tapping one plays that
 * moment of the match video. Used on every stat that has proof behind it.
 */
export function Timecode({
  children,
  note,
  muted,
  className,
  ...props
}: ComponentProps<"button"> & { note?: string; muted?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "group inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border pr-3 pl-1.5 font-mono text-[12px] font-semibold transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96] disabled:cursor-default",
        muted
          ? "border-line bg-raised text-ink-3"
          : "border-brand-line bg-brand-soft text-brand-ink hover:border-brand/50 hover:bg-[color-mix(in_oklab,var(--color-brand-soft),var(--color-brand)_10%)]",
        className,
      )}
      {...props}
    >
      <PlayBadge muted={muted} />
      <span className="tabular">{children}</span>
      {note && <span className={cn("font-sans font-medium", muted ? "text-ink-3" : "text-ink-2")}>{note}</span>}
    </button>
  );
}

/** Green, yellow or red: how much to trust a stat. */
export function TrustDot({ level, className }: { level: "green" | "yellow" | "red"; className?: string }) {
  const label = level === "green" ? "Solid" : level === "yellow" ? "Some doubt" : "Don't trust yet";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full",
        level === "green" ? "bg-good" : level === "yellow" ? "bg-warn" : "bg-bad",
        className,
      )}
    />
  );
}
