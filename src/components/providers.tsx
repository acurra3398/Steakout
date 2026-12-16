"use client";

import { SerwistProvider } from "@serwist/next/react";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { refreshEventIfStale, useEventKey } from "@/lib/event";
import { MeProvider, useMe } from "@/lib/session";
import { startSync } from "@/lib/sync";

/** Keeps data moving in the background once someone is signed in. */
function Background() {
  const me = useMe();
  const eventKey = useEventKey();
  const signedIn = me.status === "member" || me.status === "not-joined";

  useEffect(() => {
    if (!signedIn) return;
    const stop = startSync();
    // Ask the browser not to clear our data when the phone runs low on space.
    void navigator.storage?.persist?.();
    return stop;
  }, [signedIn]);

  useEffect(() => {
    if (me.status !== "member" || !eventKey) return;
    const tick = () => void refreshEventIfStale(eventKey).catch(() => {});
    tick();
    const id = setInterval(tick, 60_000);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", tick);
    };
  }, [me.status, eventKey]);

  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SerwistProvider swUrl="/sw.js" disable={process.env.NODE_ENV === "development"} reloadOnOnline={false}>
      <MeProvider>
        <Background />
        {children}
        <Toaster position="top-center" />
      </MeProvider>
    </SerwistProvider>
  );
}
