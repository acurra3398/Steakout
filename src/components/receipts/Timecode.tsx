"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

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
        "group inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line bg-card pr-2.5 pl-2 font-mono text-[12px] text-ink transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] hover:border-line-strong hover:bg-raised active:scale-[0.97] disabled:cursor-default disabled:opacity-60",
        muted && "text-ink-3",
        className,
      )}
      {...props}
    >
      <svg viewBox="0 0 8 10" aria-hidden className={cn("h-2.5 w-2 shrink-0", muted ? "fill-ink-3" : "fill-tally")}>
        <path d="M0 0 L8 5 L0 10 Z" />
      </svg>
      <span className="tabular">{children}</span>
      {note && <span className="font-sans text-ink-3">{note}</span>}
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
        "inline-block size-2 shrink-0 rounded-full",
        level === "green" ? "bg-good" : level === "yellow" ? "bg-warn" : "bg-bad",
        className,
      )}
    />
  );
}
