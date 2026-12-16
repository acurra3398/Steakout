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
