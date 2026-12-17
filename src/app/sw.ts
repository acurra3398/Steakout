/// <reference lib="webworker" />
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist, CacheFirst, ExpirationPlugin } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    cleanupOutdatedCaches: true,
    // Pages take their subject from the query (/team?n=254), so one cached
    // page serves every team. Ignore every query param when matching the
    // precache except Next's _rsc, so RSC fetches never get HTML back.
    ignoreURLParametersMatching: [/^(?!_rsc$).*/],
  },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Our API is live data: never serve it from a cache.
    { matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/"), handler: new NetworkOnly() },
    // The QR scanner's wasm decoder, so scanning works offline.
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/zxing/"),
      handler: new CacheFirst({ cacheName: "zxing", plugins: [new ExpirationPlugin({ maxEntries: 4 })] }),
    },
    ...defaultCache,
  ],
});

serwist.addEventListeners();

/* ---------- shift alerts (Web Push) ---------- */

// The payload is PushPayload from src/lib/nexus/message.ts. "{time}" in the body
// becomes the start time in this phone's own time zone.
interface AlertPush {
  title?: string;
  body?: string;
  at?: number | null;
  url?: string;
  tag?: string;
}

function readPush(data: PushMessageData | null): AlertPush {
  try {
    return (data?.json() as AlertPush) ?? {};
  } catch {
    return { body: data?.text() };
  }
}

/** Only our own pages, so a push can never send the app somewhere else. */
function samePath(url: string | undefined): string {
  try {
    const u = new URL(url ?? "/", self.location.origin);
    return u.origin === self.location.origin ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}

self.addEventListener("push", (event) => {
  const p = readPush(event.data);
  const time =
    typeof p.at === "number" ? new Date(p.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "soon";
  // iPhones drop the subscription after pushes that show nothing, so always show one.
  event.waitUntil(
    self.registration.showNotification(p.title || "Steakout", {
      body: (p.body ?? "").replace("{time}", time),
      tag: p.tag,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: samePath(p.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = samePath((event.notification.data as { url?: string } | null)?.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        try {
          await w.focus();
          await w.navigate(path);
          return;
        } catch {
          // Can't drive this window (iOS sometimes refuses): open a new one below.
        }
      }
      await self.clients.openWindow(path);
    })(),
  );
});
