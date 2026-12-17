"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The head scout page is a list of tools. Each tool is one <LeadSection>:
 *
 *   <LeadSection id="assign" title="Assignments" summary={<AssignSummary />}>
 *     <AssignSection />
 *   </LeadSection>
 *
 * On a phone, /lead shows the list (title + summary per tool) and /lead?tab=assign
 * shows that tool alone. On a laptop, the list sits on the left and the open
 * tool on the right. `summary` only renders in the list, and children only
 * when the tool is open, so closed tools cost nothing. A section with `href`
 * is a plain link to another page.
 */

type Mode = { kind: "list"; active: string; open: boolean } | { kind: "content"; tab: string };

const ModeContext = createContext<Mode>({ kind: "list", active: "", open: false });

export function LeadSections({
  tab,
  fallback,
  children,
}: {
  /** The open tool from ?tab=, or null for the list. */
  tab: string | null;
  /** What the right pane shows on a laptop when no tool is open. */
  fallback: string;
  children: ReactNode;
}) {
  const shown = tab ?? fallback;
  return (
    <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-8">
      <nav aria-label="Head scout tools" className={cn("lg:sticky lg:top-6", tab && "hidden lg:block")}>
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card">
          <ModeContext.Provider value={{ kind: "list", active: shown, open: tab != null }}>{children}</ModeContext.Provider>
        </ul>
      </nav>
      {/* On a phone with no tool open this pane is hidden; on a laptop it shows the fallback. */}
      <div className={cn("min-w-0", !tab && "hidden lg:block")}>
        <ModeContext.Provider value={{ kind: "content", tab: shown }}>{children}</ModeContext.Provider>
      </div>
    </div>
  );
}

export function LeadSection({
  id,
  title,
  summary,
  href,
  children,
}: {
  id: string;
  title: string;
  /** One short line for the list, like "4 of 6 here". */
  summary?: ReactNode;
  /** Link somewhere else instead of opening here. */
  href?: string;
  children?: ReactNode;
}) {
  const mode = useContext(ModeContext);
  if (mode.kind === "list") {
    const active = mode.active === id;
    return (
      <li>
        <Link
          href={href ?? `/lead?tab=${id}`}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-raised",
            // With no tool open, the laptop's right pane shows the fallback: mark it there only.
            active && (mode.open ? "bg-raised" : "lg:bg-raised"),
          )}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">{title}</span>
            {summary && <span className="tabular mt-0.5 block truncate text-[13px] text-ink-3">{summary}</span>}
          </span>
          <ChevronRight className="size-[18px] shrink-0 text-ink-3" strokeWidth={1.5} />
        </Link>
      </li>
    );
  }
  if (href || mode.tab !== id) return null;
  return <section aria-label={title}>{children}</section>;
}
