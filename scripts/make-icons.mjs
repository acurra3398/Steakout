// Renders the app icon (assets/icon.svg) to the PNG sizes the manifest and iOS need.
// Run: node scripts/make-icons.mjs  (uses Playwright's WebKit)
import { webkit } from "@playwright/test";
import { readFileSync } from "node:fs";

const svg = readFileSync(new URL("../assets/icon.svg", import.meta.url), "utf8");
const sizes = [
  ["public/icons/icon-192.png", 192, false],
  ["public/icons/icon-512.png", 512, false],
  ["public/icons/maskable-512.png", 512, true],
  ["public/apple-touch-icon.png", 180, false],
];
const browser = await webkit.launch();
const page = await browser.newPage();
for (const [out, size, maskable] of sizes) {
  // Maskable icons need the mark inside the middle 80%.
  const inner = maskable ? Math.round(size * 0.7) : size;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:#171717">
     <div style="width:${inner}px;height:${inner}px">${svg.replace("<svg", `<svg width="${inner}" height="${inner}"`)}</div></body></html>`,
  );
  await page.screenshot({ path: out, omitBackground: false });
  console.log("wrote", out);
}
await browser.close();
