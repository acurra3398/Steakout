"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { syncNow, syncStore, type SyncState } from "@/lib/sync";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";

export function useSync(): SyncState {
  return useSyncExternalStore(syncStore.subscribe, syncStore.get, syncStore.get);
}

function describe(s: SyncState, now: number): { tone: "good" | "warn" | "bad" | "idle"; label: string } {
  const waiting = s.pending ? ` · ${s.pending} waiting` : "";
  switch (s.status) {
    case "syncing":
      return { tone: "idle", label: "Syncing" };
    case "offline":
      return { tone: "warn", label: `Offline${waiting}` };
    case "error":
      return { tone: "bad", label: `Sync failed${waiting}` };
    case "signed-out":
      return { tone: "warn", label: "Signed out" };
    case "unconfigured":
      return { tone: "warn", label: "Not connected" };
    default:
      return s.lastSyncedAt
        ? { tone: s.pending ? "warn" : "good", label: `Synced ${relTime(s.lastSyncedAt, now)}${waiting}` }
        : { tone: "idle", label: "Not synced yet" };
  }
}

const dot = {
  good: "bg-good",
  warn: "bg-warn",
  bad: "bg-bad",
  idle: "bg-ink-3",
};

/** A small status line. Tap to sync now. */
export function SyncStatus({ className, compact }: { className?: string; compact?: boolean }) {
  const s = useSync();
  const now = useNow(15_000);
  const { tone, label } = describe(s, now);
  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      title={s.error ?? label}
      className={cn(
        "inline-flex h-11 items-center gap-2 rounded-md px-2 text-[13px] text-ink-2 transition-colors hover:bg-raised",
        compact && "-mr-2.5 w-11 shrink-0 justify-center",
        className,
      )}
    >
      <span className={cn("size-2 shrink-0 rounded-full", dot[tone], s.status === "syncing" && "opacity-50")} />
      {compact ? <span className="sr-only">{label}</span> : <span className="tabular truncate">{label}</span>}
    </button>
  );
}
