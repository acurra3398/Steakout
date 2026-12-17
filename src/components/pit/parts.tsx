"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A white card with a hairline, padded 20 (16 on small phones). */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-soft)] sm:p-5", className)}>{children}</section>
  );
}

export function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-[18px] leading-6 font-bold">{children}</h2>
      {aside && <div className="tabular shrink-0 text-[13px] text-ink-3">{aside}</div>}
    </div>
  );
}

/** A segmented control made of links, so the choice lives in the URL. */
export function Segments({ items }: { items: { href: string; label: ReactNode; active: boolean }[] }) {
  return (
    <nav
      className="grid gap-1 rounded-[14px] bg-area-soft p-1"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          replace
          scroll={false}
          aria-current={it.active ? "page" : undefined}
          className={cn(
            "tabular flex h-11 items-center justify-center truncate rounded-[10px] px-2 text-[15px] font-semibold text-area-ink transition-colors duration-150 ease-[var(--ease-out)] hover:bg-card/60",
            it.active && "bg-area-fill text-area-on shadow-[var(--shadow-press)] hover:bg-area-fill",
          )}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

/** Filter chips that live in component state. */
export function Chips<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
}) {
  return (
    <div className="grid gap-1 rounded-[14px] bg-area-soft p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "tabular flex h-11 items-center justify-center truncate rounded-[10px] px-2 text-[15px] font-semibold text-area-ink transition-colors duration-150 ease-[var(--ease-out)] hover:bg-card/60",
            value === o.value && "bg-area-fill text-area-on shadow-[var(--shadow-press)] hover:bg-area-fill",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Big search box: 16px text so iOS doesn't zoom in. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <input
      type="search"
      aria-label={label}
      placeholder={placeholder}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-11 w-full rounded-[12px] border border-line-strong bg-card px-3 text-[16px] shadow-[var(--shadow-soft)] transition-colors outline-none placeholder:text-ink-3 focus-visible:border-area focus-visible:ring-3 focus-visible:ring-area/20"
    />
  );
}

/** Team number and name as one title. */
export function TeamTitle({ team, name }: { team: number; name: string }) {
  return (
    <>
      <span className="figure">{team}</span>
      {name && <span className="ml-2 font-bold text-ink-2">{name}</span>}
    </>
  );
}

/** A thin bar for "27 of 36 done". */
export function Progress({ value, max, className }: { value: number; max: number; className?: string }) {
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-area-soft", className)} aria-hidden>
      <div className="h-full rounded-full bg-area" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  );
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Pit A12": where a team's pit is, from Nexus. Pit orange on any page. */
export function PitAddress({ pit, className }: { pit: string; className?: string }) {
  return (
    <span
      className={cn("tabular inline-flex h-6 shrink-0 items-center rounded-full bg-orange-soft px-2.5 text-[12px] leading-none font-semibold whitespace-nowrap text-orange-ink", className)}
    >
      Pit {pit}
    </span>
  );
}
