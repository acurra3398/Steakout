"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PlayItem } from "@/components/receipts/moments";
import type { Trust } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { searchRows, type TeamRow } from "./teams-list";
import { FigureChip, TrustInfo } from "./ui";

export interface CompareCell {
  value: string;
  /** Null for numbers that have no clips (EPA, OPR). */
  proof: PlayItem[] | null;
  trust: Trust | null;
  sample: string | null;
  better: boolean;
}

export interface CompareLine {
  key: string;
  label: string;
  cells: CompareCell[];
}

const cols = (n: number) => (n === 3 ? "grid-cols-3" : n === 2 ? "grid-cols-2" : "grid-cols-1");

/** Team numbers across the top; stays in view while the rows scroll. */
export function CompareHeader({ rows, onRemove }: { rows: TeamRow[]; onRemove: (team: number) => void }) {
  return (
    <div className={cn("sticky top-[env(safe-area-inset-top)] z-10 -mx-4 grid gap-2 border-b border-line bg-card/95 px-4 py-2 shadow-[0_6px_16px_-12px_rgb(20_23_38/0.25)] backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8", cols(rows.length))}>
      {rows.map((r) => (
        <div key={r.team} className={cn("flex min-w-0 items-center gap-1", rows.length === 3 && "max-[479px]:flex-col max-[479px]:gap-0")}>
          <Link href={`/team?n=${r.team}`} className={cn("min-w-0 flex-1 py-1", rows.length === 3 && "max-[479px]:w-full max-[479px]:text-center")}>
            <span className="figure block text-[clamp(21px,6vw,28px)] leading-8">{r.team}</span>
            <span className="block truncate text-[13px] font-semibold text-area-ink">{r.name}</span>
          </Link>
          <Button variant="ghost" size="icon" aria-label={`Remove ${r.team}`} onClick={() => onRemove(r.team)}>
            <X className="text-ink-2" strokeWidth={2} />
          </Button>
        </div>
      ))}
    </div>
  );
}

function BetterMark({ n }: { n: number }) {
  return <span className="mt-0.5 block text-[12px] font-bold text-good-ink">{n > 2 ? "Best" : "Better"}</span>;
}

/** One metric across the teams: value (tap to play), trust dot, sample, and which is better. */
function Line({ line }: { line: CompareLine }) {
  const n = line.cells.length;
  return (
    <div className="border-b border-line py-3">
      <p className="text-[13px] font-semibold text-ink-2">{line.label}</p>
      <div className={cn("mt-1.5 grid gap-2", cols(n))}>
        {line.cells.map((c, i) => (
          <div key={i} className={cn("min-w-0 rounded-[14px] px-2.5 py-2", n === 3 && "max-[479px]:px-1 max-[479px]:text-center", c.better ? "bg-good-soft ring-1 ring-good/30" : "bg-card ring-1 ring-line")}>
            {c.proof ? (
              <FigureChip value={c.value} proof={c.proof} className={cn("max-w-full bg-card", n === 3 && "max-[479px]:gap-1 max-[479px]:px-1 max-[479px]:text-[12px]")} />
            ) : (
              <span className={cn("figure flex h-11 items-center text-[22px]", n === 3 && "max-[479px]:justify-center max-[479px]:text-[19px]")}>{c.value}</span>
            )}
            {(c.trust || c.sample) && (
              <div className={cn("flex min-w-0 items-center", n === 3 && "max-[479px]:justify-center")}>
                {c.trust && <TrustInfo trust={c.trust} className="-ml-1 min-w-0 shrink gap-1" sample={c.sample} />}
                {c.sample && !c.trust && <span className="tabular text-[12px] text-ink-2">{c.sample}</span>}
              </div>
            )}
            {c.better && <BetterMark n={n} />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CompareSection({ title, lines }: { title: string; lines: CompareLine[] }) {
  return (
    <section className="mt-6">
      <h2 className="flex items-center gap-2 text-[20px] leading-7 font-extrabold">
        <span aria-hidden className="h-5 w-1.5 rounded-full bg-area" />
        {title}
      </h2>
      <div className="mt-1">
        {lines.map((l) => (
          <Line key={l.key} line={l} />
        ))}
      </div>
    </section>
  );
}

/** Search and add a team (up to three). */
export function AddTeam({ rows, exclude, onAdd, children }: { rows: TeamRow[]; exclude: number[]; onAdd: (team: number) => void; children?: ReactNode }) {
  const [q, setQ] = useState("");
  const found = q.trim() ? searchRows(rows, q).filter((r) => !exclude.includes(r.team)).slice(0, 6) : [];
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5">
      {children}
      <Input
        type="search"
        inputMode="search"
        placeholder="Add a team by number or name"
        aria-label="Add a team"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-11 text-[16px]"
      />
      {found.length > 0 && (
        <ul className="mt-2">
          {found.map((r) => (
            <li key={r.team}>
              <button
                type="button"
                onClick={() => {
                  onAdd(r.team);
                  setQ("");
                }}
                className="flex min-h-11 w-full items-baseline gap-2 rounded-[10px] px-2 pt-2.5 text-left hover:bg-area-soft"
              >
                <span className="figure">{r.team}</span>
                <span className="truncate text-ink-2">{r.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
