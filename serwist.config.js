// Builds the service worker after `next build` (Serwist configurator mode,
// which works with Turbopack). Prerendered pages are precached, so every
// screen opens with no internet once the app has loaded once.
import { serwist } from "@serwist/next/config";

export default serwist({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  globIgnores: ["public/zxing/**"],
});
