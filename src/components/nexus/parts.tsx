"use client";

import type { ReactNode } from "react";
import { nexusEventUrl } from "@/lib/nexus/types";
import { cn } from "@/lib/utils";

/** Visual pieces shared by the Nexus components, kept here so a reskin changes them in one place. */

/** A card, like the rest of the app's. */
export function NexusCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-soft)]", className)}>{children}</section>
  );
}

/** The link back Nexus asks for wherever its data shows. */
export function NexusLink({ eventKey, className }: { eventKey: string; className?: string }) {
  return (
    <a
      href={nexusEventUrl(eventKey)}
      target="_blank"
      rel="noreferrer"
      className={cn("underline decoration-line-strong underline-offset-2 transition-colors hover:text-ink", className)}
    >
      Nexus
    </a>
  );
}

/** 10:42, in this phone's time zone. */
export const clockTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "just now", or "as of 10:31" once the status is a couple of minutes old. */
export function asOf(ms: number, now: number): string {
  return now - ms < 2 * 60_000 ? "just now" : `as of ${clockTime(ms)}`;
}
