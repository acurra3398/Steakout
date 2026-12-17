"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** This copy of the app, stamped at build time (next.config.ts). */
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? null;

interface Latest {
  build: string;
  message?: string;
}

const CHECK_MS = 3 * 60_000;

/**
 * Says when a newer build is live: "New version available · build 14b1309", with what changed.
 * Checks on open, every 3 minutes, and whenever the app comes back to the front. Update waits
 * for the new service worker so the reload opens the new build, offline pages included.
 * Live scouting covers it, so it never interrupts a match.
 */
export function UpdateBanner() {
  const [latest, setLatest] = useState<Latest | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const check = useCallback(async () => {
    if (BUILD_ID === "dev" || !navigator.onLine) return;
    try {
      const res = await fetch("/api/version", { cache: "no-store" });
      if (!res.ok) return;
      const v = (await res.json()) as Partial<Latest>;
      if (v.build && v.build !== "dev" && v.build !== BUILD_ID) setLatest({ build: v.build, message: v.message });
    } catch {
      /* offline or the server is between deploys: try again later */
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void check(), 4000);
    const timer = setInterval(() => void check(), CHECK_MS);
    const onFront = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onFront);
    window.addEventListener("online", onFront);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFront);
      window.removeEventListener("online", onFront);
    };
  }, [check]);

  async function update() {
    setUpdating(true);
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
        // The new worker skips waiting; give it a moment to take over before reloading.
        if (reg.installing || reg.waiting) {
          await new Promise<void>((done) => {
            const timeout = setTimeout(done, 8000);
            navigator.serviceWorker.addEventListener("controllerchange", () => {
              clearTimeout(timeout);
              done();
            }, { once: true });
          });
        }
      }
    } finally {
      location.reload();
    }
  }

  if (!latest || dismissed === latest.build) return null;

  return (
    <div className="pt-safe fixed inset-x-0 top-0 z-40 px-3 pt-2" role="status">
      <div className="mx-auto flex max-w-xl items-center gap-3 rounded-[16px] border border-brand-line bg-card px-4 py-3 shadow-[var(--shadow-float)]">
        <RefreshCw className="size-5 shrink-0 text-brand" strokeWidth={2} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">New version available</p>
          <p className="truncate text-[13px] text-ink-2">
            Build <span className="font-mono">{latest.build}</span>
            {latest.message ? `: ${latest.message}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(latest.build)}
          className="min-h-11 shrink-0 px-1 text-[14px] font-semibold text-ink-2"
        >
          Later
        </button>
        <Button size="sm" disabled={updating} onClick={() => void update()} className="h-11 shrink-0 px-4">
          {updating ? "Updating" : "Update"}
        </Button>
      </div>
    </div>
  );
}
