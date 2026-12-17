"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A white card with a hairline, padded 20 (16 on small phones). */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-line bg-card p-4 sm:p-5", className)}>{children}</section>
  );
}

export function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-[17px] leading-6 font-medium">{children}</h2>
      {aside && <div className="tabular shrink-0 text-[13px] text-ink-3">{aside}</div>}
    </div>
  );
}

/** A segmented control made of links, so the choice lives in the URL. */
export function Segments({ items }: { items: { href: string; label: ReactNode; active: boolean }[] }) {
  return (
    <nav
      className="grid gap-1 rounded-[12px] bg-sunken p-1"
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
            "tabular flex h-11 items-center justify-center truncate rounded-[8px] px-2 text-[15px] text-ink-2 transition-colors duration-150 ease-[var(--ease-out)] hover:text-ink",
            it.active && "bg-card text-ink shadow-[var(--shadow-soft)]",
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
    <div className="grid gap-1 rounded-[12px] bg-sunken p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "tabular flex h-11 items-center justify-center truncate rounded-[8px] px-2 text-[15px] text-ink-2 transition-colors duration-150 ease-[var(--ease-out)] hover:text-ink",
            value === o.value && "bg-card text-ink shadow-[var(--shadow-soft)]",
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
      className="h-11 w-full rounded-[10px] border border-line-strong bg-card px-3 text-[16px] placeholder:text-ink-3"
    />
  );
}

/** Team number and name as one title. */
export function TeamTitle({ team, name }: { team: number; name: string }) {
  return (
    <>
      <span className="tabular font-mono">{team}</span>
      {name && <span className="ml-2 text-ink-2">{name}</span>}
    </>
  );
}

/** A thin bar for "27 of 36 done". */
export function Progress({ value, max, className }: { value: number; max: number; className?: string }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-sunken", className)} aria-hidden>
      <div className="h-full rounded-full bg-good" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  );
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
