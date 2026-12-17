#!/usr/bin/env node
/**
 * Screenshots pages the way an iPhone sees them, for checking UI work.
 *   node scripts/shots.mjs <outDir> [--base http://localhost:3200] [--as demo-scout-1] [--wide] /path /other?x=1
 * Needs the dev server running with NEXT_PUBLIC_DEMO=1. --as picks the demo user; --wide uses a laptop size.
 * Logs page errors and console errors so broken pages are obvious.
 */
import { devices, webkit } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  if (i === -1) return fallback;
  const [, value] = args.splice(i, 2);
  return value;
};
const wide = args.includes("--wide") ? (args.splice(args.indexOf("--wide"), 1), true) : false;
const base = flag("--base", "http://localhost:3200");
const as = flag("--as", null);
const [out, ...paths] = args;
if (!out || paths.length === 0) {
  console.error("Usage: node scripts/shots.mjs <outDir> [--as demo-scout-1] [--wide] /path ...");
  process.exit(1);
}
await mkdir(out, { recursive: true });

const browser = await webkit.launch();
const ctx = await browser.newContext(wide ? { viewport: { width: 1280, height: 860 } } : { ...devices["iPhone 15"] });
if (as) await ctx.addInitScript((id) => localStorage.setItem("steakout-demo-user", id), as);
// Screenshots show the page, not the add-to-home-screen prompt.
await ctx.addInitScript(() => localStorage.setItem("steakout.installDismissedAt", String(Date.now())));
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
page.on("console", (m) => m.type() === "error" && console.log("CONSOLE ERROR", m.text().slice(0, 300)));
for (const p of paths) {
  await page.goto(base + p, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  const file = `${out}/${(p.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home") + (wide ? "-wide" : "")}.png`;
  await page.screenshot({ path: file, fullPage: true });
  console.log("saved", file, "at", page.url());
}
await browser.close();
