"use client";

import type { ReactNode } from "react";
import { STATIONS, type Station } from "@/game/types";
import { matchLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Matches down, the six driver stations across. Used by Assignments and
 * Coverage. The cells are <GridCell>s; all the look lives in this file.
 */

const red = (s: Station) => s.startsWith("red");

export function MatchGrid({
  rows,
  cell,
}: {
  rows: { matchKey: string; ours?: boolean }[];
  cell: (matchKey: string, station: Station) => ReactNode;
}) {
  const cols = "grid grid-cols-[40px_repeat(6,minmax(0,1fr))] gap-1 lg:grid-cols-[56px_repeat(6,minmax(0,1fr))]";
  return (
    <div role="table" aria-label="Matches and stations">
      <div role="row" className={cn(cols, "sticky top-[env(safe-area-inset-top)] z-10 bg-page py-1.5")}>
        <span role="columnheader" className="sr-only">
          Match
        </span>
        <span aria-hidden />
        {STATIONS.map((s) => (
          <span
            key={s}
            role="columnheader"
            className={cn("text-center text-[12px] font-medium", red(s) ? "text-red-ink" : "text-blue-ink")}
          >
            {red(s) ? "R" : "B"}
            {s.at(-1)}
          </span>
        ))}
      </div>
      <div className="space-y-1">
        {rows.map((r) => (
          <div role="row" key={r.matchKey} className={cols}>
            <span role="rowheader" className="flex flex-col justify-center">
              <span className={cn("tabular font-mono text-[13px]", r.ours && "font-medium")}>{matchLabel(r.matchKey)}</span>
              {r.ours && <span className="text-[11px] leading-none text-tally-ink">686</span>}
            </span>
            {STATIONS.map((s) => (
              <div role="cell" key={s} className="min-w-0">
                {cell(r.matchKey, s)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export type CellTone = "filled" | "open" | "good" | "warn" | "bad" | "muted";

/** One station in one match: the team on top, a short line below. */
export function GridCell({
  station,
  team,
  ours,
  tone,
  line,
  badge,
  label,
  onClick,
}: {
  station: Station;
  team: number | null;
  ours?: boolean;
  tone: CellTone;
  line: ReactNode;
  /** Small count in the corner, like a second scout. */
  badge?: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "relative flex h-[52px] w-full min-w-0 flex-col items-center justify-center rounded-[8px] border px-0.5 transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
        tone === "filled" && "border-line bg-card hover:bg-raised",
        tone === "open" && "border-dashed border-line-strong bg-transparent hover:bg-raised",
        tone === "good" && "border-good/25 bg-good-soft",
        tone === "warn" && "border-warn/30 bg-warn-soft",
        tone === "bad" && "border-bad/25 bg-bad-soft",
        tone === "muted" && "border-line bg-raised",
      )}
    >
      <span
        className={cn(
          "tabular font-mono text-[11px] leading-4",
          red(station) ? "text-red-ink" : "text-blue-ink",
          ours && "font-medium underline underline-offset-2",
        )}
      >
        {team ?? "–"}
      </span>
      <span
        className={cn(
          "w-full truncate text-center text-[12px] leading-4",
          tone === "open" || tone === "muted" ? "text-ink-3" : tone === "bad" ? "text-bad-ink" : "text-ink",
        )}
      >
        {line}
      </span>
      {badge != null && (
        <span className="tabular absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[10px] leading-none text-white">
          {badge}
        </span>
      )}
    </button>
  );
}

/** A small "Name 9" count, for who has how many matches. */
export function CountChip({ name, n, dim }: { name: string; n: number; dim?: boolean }) {
  return (
    <span className={cn("tabular inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-[13px]", dim && "text-ink-3")}>
      {name}
      <span className="text-ink-3">{n}</span>
    </span>
  );
}
