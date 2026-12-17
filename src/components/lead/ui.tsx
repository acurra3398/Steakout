"use client";

import { Minus, Plus, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

/** A card on the head scout page. */
export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("rounded-[var(--radius-card)] border border-line bg-card p-5", className)}>
      {children}
    </section>
  );
}

export function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-[17px] font-medium">{children}</h2>
      {aside && <div className="tabular shrink-0 text-[13px] text-ink-3">{aside}</div>}
    </div>
  );
}

/** Big text input: 16px text so iPhone doesn't zoom in. */
export const inputClass =
  "h-11 w-full min-w-0 rounded-[10px] border border-line-strong bg-card px-3 text-[16px] transition-colors outline-none placeholder:text-ink-3 focus-visible:border-ink";

export const selectClass =
  "tabular h-11 w-full min-w-0 rounded-[10px] border border-line-strong bg-card px-3 font-mono text-[16px]";

/** A toggle chip, 44 px tall. */
export function Chip({
  on,
  onClick,
  children,
  className,
  disabled,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "h-11 rounded-[10px] border px-4 text-[15px] transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-50",
        on ? "border-ink bg-ink text-white" : "border-line bg-card text-ink hover:bg-raised",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** − value + with 44 px buttons. */
export function Stepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  format = String,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  format?: (v: number) => string;
}) {
  const btn =
    "flex size-11 items-center justify-center rounded-[10px] border border-line bg-card text-ink-2 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-raised active:scale-[0.97] disabled:opacity-40";
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" className={btn} aria-label={`Less ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        <Minus className="size-[18px]" strokeWidth={1.5} />
      </button>
      <span className="tabular min-w-12 text-center font-mono text-[17px]" aria-live="polite">
        {format(value)}
      </span>
      <button type="button" className={btn} aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        <Plus className="size-[18px]" strokeWidth={1.5} />
      </button>
    </div>
  );
}

/** A calm problem line under an action. */
export function Problem({ children, className }: { children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p role="status" className={cn("rounded-[10px] bg-warn-soft px-3 py-2.5 text-[14px] text-warn-ink", className)}>
      {children}
    </p>
  );
}

/** Says an action needs internet. */
export function OfflineNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[14px] text-ink-2">
      <WifiOff className="size-[18px] shrink-0 text-ink-3" strokeWidth={1.5} />
      {children}
    </p>
  );
}

/** A bottom sheet with a title and a scrolling body. Centered and narrower on wide screens. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <DrawerContent className="data-[vaul-drawer-direction=bottom]:max-h-[88dvh] sm:mx-auto sm:max-w-lg sm:rounded-t-[18px]">
        <DrawerHeader className="px-5 pt-3 pb-2 text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
          <DrawerTitle className="text-[17px] font-medium text-ink">{title}</DrawerTitle>
          {description ? (
            <DrawerDescription className="text-[14px] text-ink-2">{description}</DrawerDescription>
          ) : (
            <DrawerDescription className="sr-only">{typeof title === "string" ? title : "Details"}</DrawerDescription>
          )}
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">{footer}</div>}
      </DrawerContent>
    </Drawer>
  );
}

/** Small grey label above a group. */
export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-[13px] text-ink-3">
      {children}
    </label>
  );
}

/** A quiet underlined action, 44 px tall. */
export function TextButton({
  children,
  onClick,
  disabled,
  className,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn("h-11 rounded-[10px] px-3 text-[14px] text-ink-2 underline underline-offset-4 disabled:opacity-40", className)}
    >
      {children}
    </button>
  );
}

/** An on/off button with words for each state, like Here / Not here. */
export function OnOff({
  on,
  onClick,
  label,
  children,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "h-11 w-24 shrink-0 rounded-[10px] border text-[15px] transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
        on ? "border-good/30 bg-good-soft text-good-ink" : "border-line bg-card text-ink-2 hover:bg-raised",
      )}
    >
      {children}
    </button>
  );
}

/** A list row inside a card: full width, at least 64 px tall. */
export function RowButton({ children, onClick, className }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("flex min-h-16 w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-raised", className)}
    >
      {children}
    </button>
  );
}
