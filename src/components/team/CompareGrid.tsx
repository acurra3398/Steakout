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
    <div className={cn("sticky top-0 z-10 -mx-4 grid gap-2 border-b border-line bg-page px-4 py-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8", cols(rows.length))}>
      {rows.map((r) => (
        <div key={r.team} className="flex min-w-0 items-center gap-1">
          <Link href={`/team?n=${r.team}`} className="min-w-0 flex-1 py-1">
            <span className="tabular block font-mono text-[22px] leading-7">{r.team}</span>
            <span className="block truncate text-[13px] text-ink-3">{r.name}</span>
          </Link>
          <Button variant="ghost" size="icon" aria-label={`Remove ${r.team}`} onClick={() => onRemove(r.team)}>
            <X className="text-ink-3" strokeWidth={1.5} />
          </Button>
        </div>
      ))}
    </div>
  );
}

function BetterMark({ n }: { n: number }) {
  return <span className="block text-[12px] text-good-ink">{n > 2 ? "Best" : "Better"}</span>;
}

/** One metric across the teams: value (tap to play), trust dot, sample, and which is better. */
function Line({ line }: { line: CompareLine }) {
  const n = line.cells.length;
  return (
    <div className="border-b border-line py-3">
      <p className="text-[13px] text-ink-3">{line.label}</p>
      <div className={cn("mt-1.5 grid gap-2", cols(n))}>
        {line.cells.map((c, i) => (
          <div key={i} className={cn("min-w-0 rounded-[10px] px-2 py-1.5", c.better && "bg-good-soft")}>
            {c.proof ? (
              <FigureChip value={c.value} proof={c.proof} className="max-w-full bg-card" />
            ) : (
              <span className="tabular flex h-11 items-center text-[17px]">{c.value}</span>
            )}
            {(c.trust || c.sample) && (
              <div className="flex min-w-0 items-center">
                {c.trust && <TrustInfo trust={c.trust} className="-ml-3 shrink-0" />}
                {c.sample && <span className="tabular truncate text-[12px] text-ink-3">{c.sample}</span>}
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
      <h2 className="text-[17px] font-medium">{title}</h2>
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
    <div className="rounded-[var(--radius-card)] border border-line bg-card p-5">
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
                className="flex min-h-11 w-full items-baseline gap-2 rounded-md px-2 text-left hover:bg-raised"
              >
                <span className="tabular font-mono">{r.team}</span>
                <span className="truncate text-ink-2">{r.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
