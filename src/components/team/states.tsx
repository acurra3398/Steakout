"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Panel } from "./ui";

/** A card that says why there's nothing to show, and what to do about it. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: { href: string; label: string } }) {
  return (
    <Panel>
      <h2 className="text-[18px] leading-6 font-bold">{title}</h2>
      {children && <p className="mt-1 text-[14px] text-ink-2">{children}</p>}
      {action && (
        <Button asChild size="lg" className="mt-4">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      )}
    </Panel>
  );
}

/** No event picked, or it isn't on this phone yet. */
export function NoEventData({ eventKey }: { eventKey: string | null | undefined }) {
  return eventKey ? (
    <EmptyState title="This event isn't on your phone yet" action={{ href: "/", label: "Download it from Home" }}>
      Download it once with internet. After that, team pages work in airplane mode.
    </EmptyState>
  ) : (
    <EmptyState title="No event yet">A head scout picks the event. Your app follows on its own.</EmptyState>
  );
}

export function Loading() {
  return <p className="py-8 text-center text-[13px] text-ink-3">Loading</p>;
}

/** Team number in mono, then the nickname: for page titles. */
export function TeamTitle({ team, nickname }: { team: number; nickname?: string }) {
  return (
    <>
      <span className="figure">{team}</span>
      {nickname && <span className="font-bold text-ink-2"> {nickname}</span>}
    </>
  );
}
