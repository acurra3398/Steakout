"use client";

import { LifeBuoy, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useNotes } from "@/components/prescout/data";
import { useCurrentEvent } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { useMember } from "@/lib/session";

/**
 * For head scouts: a banner at the top of every page while someone is waiting
 * for relief. It arrives with the synced note, so it works with or without
 * push notifications turned on.
 */
export function ReliefAlert() {
  const { member, isLead } = useMember();
  const { eventKey } = useCurrentEvent();
  const notes = useNotes(isLead ? eventKey : null, "relief");
  const pathname = usePathname();
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const seen = useRef<Set<string> | null>(null);

  const open = (notes ?? []).filter((n) => !n.resolvedAt && n.authorId !== member.id).sort((a, b) => b.createdAt - a.createdAt);
  const shown = open.filter((n) => !hidden.has(n.id));

  // Buzz once for each new request (where the phone supports it).
  useEffect(() => {
    if (!notes) return;
    const ids = new Set(open.map((n) => n.id));
    if (seen.current && [...ids].some((id) => !seen.current!.has(id))) navigator.vibrate?.([120, 60, 120]);
    seen.current = ids;
  });

  // The head scout page lists requests itself.
  if (!isLead || !shown.length || pathname === "/lead") return null;
  const n = shown[0];
  return (
    <div className="pt-safe fixed inset-x-0 top-0 z-40 px-3 pt-2" role="alert">
      <div className="mx-auto flex max-w-xl items-center gap-3 rounded-[16px] border border-warn/40 bg-warn-soft px-4 py-3 shadow-[var(--shadow-float)]">
        <LifeBuoy className="size-5 shrink-0 text-warn" strokeWidth={2} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">
            {n.authorName} needs relief for {matchLabel(n.matchKey ?? "")}
          </p>
          <p className="text-[13px] text-ink-2">
            {n.body}
            {shown.length > 1 ? ` · ${shown.length - 1} more waiting` : ""}
          </p>
        </div>
        <Link
          href="/lead?tab=assign"
          className="flex h-11 shrink-0 items-center rounded-[12px] bg-primary px-3.5 text-[15px] font-semibold text-primary-foreground"
        >
          Cover it
        </Link>
        <button
          type="button"
          aria-label="Hide for now"
          onClick={() => setHidden(new Set([...hidden, n.id]))}
          className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-ink-2"
        >
          <X className="size-5" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
