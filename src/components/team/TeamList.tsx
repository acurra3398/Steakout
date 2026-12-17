"use client";

import { ArrowDown, ArrowUp, Check } from "lucide-react";
import Link from "next/link";
import { TrustDot } from "@/components/receipts/Timecode";
import { Button } from "@/components/ui/button";
import type { GameConfig } from "@/game/types";
import { cn } from "@/lib/utils";
import { formatNumber, formatPrimary } from "./metric-view";
import { sortText, sortTrust, type SortKey, type SortOption, type TeamRow } from "./teams-list";

/** Sort choices as a row of buttons. Tap the current one again to flip it. */
export function SortBar({
  options,
  current,
  reverse,
  onChange,
}: {
  options: SortOption[];
  current: SortKey;
  reverse: boolean;
  onChange: (key: SortKey) => void;
}) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Sort by">
      {options.map((o) => {
        const on = o.key === current;
        const Arrow = o.ascending !== reverse ? ArrowUp : ArrowDown;
        return (
          <Button
            key={o.key}
            variant={on ? "default" : "secondary"}
            aria-pressed={on}
            onClick={() => onChange(o.key)}
            className="shrink-0 rounded-full"
          >
            {o.label}
            {on && <Arrow className="size-4" strokeWidth={1.5} aria-label={reverse ? "reversed" : undefined} />}
          </Button>
        );
      })}
    </div>
  );
}

function SelectMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full border",
        on ? "border-ink bg-ink text-card" : "border-line-strong",
      )}
    >
      {on && <Check className="size-4" strokeWidth={2} />}
    </span>
  );
}

function meta(row: TeamRow, sort: SortKey): string {
  const parts = [
    row.rank !== null && sort !== "rank" ? `Rank ${row.rank}` : null,
    row.epa !== null && sort !== "epa" ? `EPA ${formatNumber(row.epa)}` : null,
    row.stats?.played ? `${row.stats.played} scouted` : "Not scouted",
  ];
  return parts.filter(Boolean).join(" · ");
}

/** The phone list: number and name, a meta line, and the sorted value on the right. */
export function TeamListPhone({
  rows,
  sort,
  sortLabel,
  selecting,
  selected,
  onToggle,
}: {
  rows: TeamRow[];
  sort: SortKey;
  sortLabel: string;
  selecting: boolean;
  selected: number[];
  onToggle: (team: number) => void;
}) {
  return (
    <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card lg:hidden">
      {rows.map((r) => {
        const trust = sortTrust(r, sort);
        const on = selected.includes(r.team);
        const body = (
          <>
            {selecting && <SelectMark on={on} />}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="tabular font-mono text-[17px]">{r.team}</span>
                <span className="truncate text-[15px] text-ink-2">{r.name}</span>
              </span>
              <span className="tabular mt-0.5 block text-[13px] text-ink-3">{meta(r, sort)}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="tabular block text-[17px] font-medium">{sortText(r, sort)}</span>
              <span className="flex items-center justify-end gap-1.5 text-[12px] text-ink-3">
                {trust && <TrustDot level={trust.level} />}
                {sortLabel}
              </span>
            </span>
          </>
        );
        const cls = "flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-raised";
        return (
          <li key={r.team} className="border-t border-line first:border-t-0">
            {selecting ? (
              <button type="button" aria-pressed={on} onClick={() => onToggle(r.team)} className={cls}>
                {body}
              </button>
            ) : (
              <Link href={`/team?n=${r.team}`} className={cls}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The wide table: every headline metric with its trust dot. Column headers sort. */
export function TeamTable({
  game,
  rows,
  options,
  sort,
  reverse,
  onSort,
  selecting,
  selected,
  onToggle,
}: {
  game: GameConfig;
  rows: TeamRow[];
  options: SortOption[];
  sort: SortKey;
  reverse: boolean;
  onSort: (key: SortKey) => void;
  selecting: boolean;
  selected: number[];
  onToggle: (team: number) => void;
}) {
  const metrics = game.metrics.filter((m) => m.headline);
  const header = (key: SortKey, label: string, align: "left" | "right" = "right") => {
    const o = options.find((x) => x.key === key);
    const on = sort === key;
    const Arrow = o && o.ascending !== reverse ? ArrowUp : ArrowDown;
    return (
      <th key={key} scope="col" className={cn("px-3 py-2 font-normal", align === "right" ? "text-right" : "text-left")} aria-sort={on ? (o && o.ascending !== reverse ? "ascending" : "descending") : undefined}>
        <button
          type="button"
          onClick={() => onSort(key)}
          className={cn("inline-flex h-9 items-center gap-1 rounded-md px-1 text-[13px] hover:bg-raised", on ? "text-ink" : "text-ink-3")}
        >
          {label}
          {on && <Arrow className="size-3.5" strokeWidth={1.5} />}
        </button>
      </th>
    );
  };
  return (
    <div className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-line bg-card lg:block">
      <table className="w-full text-[14px] whitespace-nowrap">
        <thead className="border-b border-line">
          <tr>
            {selecting && <th className="w-10" />}
            {header("team", "Team", "left")}
            {header("rank", "Rank")}
            {header("epa", "EPA")}
            {header("opr", "OPR")}
            {metrics.map((m) => header(`m:${m.id}`, m.label))}
            <th scope="col" className="px-3 py-2 text-right text-[13px] font-normal text-ink-3">
              Scouted
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const on = selected.includes(r.team);
            return (
              <tr
                key={r.team}
                className={cn("border-t border-line transition-colors first:border-t-0 hover:bg-raised", selecting && "cursor-pointer")}
                onClick={selecting ? () => onToggle(r.team) : undefined}
              >
                {selecting && (
                  <td className="pl-4">
                    <SelectMark on={on} />
                  </td>
                )}
                <td className="px-4 py-2.5">
                  {selecting ? (
                    <span className="flex items-baseline gap-2">
                      <span className="tabular font-mono">{r.team}</span>
                      <span className="truncate text-ink-2">{r.name}</span>
                    </span>
                  ) : (
                    <Link href={`/team?n=${r.team}`} className="flex items-baseline gap-2 hover:underline">
                      <span className="tabular font-mono">{r.team}</span>
                      <span className="truncate text-ink-2">{r.name}</span>
                    </Link>
                  )}
                </td>
                <td className="tabular px-4 text-right">{r.rank ?? "–"}</td>
                <td className="tabular px-4 text-right">{formatNumber(r.epa)}</td>
                <td className="tabular px-4 text-right">{formatNumber(r.opr)}</td>
                {metrics.map((m) => {
                  const s = r.stats?.metrics[m.id];
                  const trust = s?.n ? r.stats?.trust[m.id] : undefined;
                  return (
                    <td key={m.id} className="tabular px-4 text-right">
                      <span className="inline-flex items-center gap-2">
                        {formatPrimary(s)}
                        {trust ? <TrustDot level={trust.level} /> : <span className="inline-block size-2" />}
                      </span>
                    </td>
                  );
                })}
                <td className="tabular px-4 text-right text-ink-3">{r.stats?.played ?? 0}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Fixed above the tab bar while picking teams to compare. */
export function CompareBar({ selected, onCancel }: { selected: number[]; onCancel: () => void }) {
  const ready = selected.length >= 2;
  return (
    <div className="pb-safe fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-card lg:bottom-0 lg:left-60">
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 text-[14px] text-ink-2">
          {selected.length ? <span className="tabular font-mono text-ink">{selected.join(", ")}</span> : "Pick 2 or 3 teams"}
          {selected.length === 1 && " · pick 1 or 2 more"}
        </p>
        <Button variant="ghost" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        {ready ? (
          <Button asChild size="lg">
            <Link href={`/compare?t=${selected.join(",")}`}>Compare</Link>
          </Button>
        ) : (
          <Button size="lg" disabled>
            Compare
          </Button>
        )}
      </div>
    </div>
  );
}
