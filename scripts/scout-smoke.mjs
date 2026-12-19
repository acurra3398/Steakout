#!/usr/bin/env node
/** Run against a local production build with NEXT_PUBLIC_DEMO=1 and no Supabase keys. */
import { devices, webkit, expect } from "@playwright/test";
import assert from "node:assert/strict";

const base = new URL(process.argv[2] ?? "http://127.0.0.1:3426");
assert(["localhost", "127.0.0.1"].includes(base.hostname));
const browser = await webkit.launch();
try {
  for (const [width, height] of [
    [375, 667],
    [393, 852],
  ]) {
    const context = await browser.newContext({ ...devices["iPhone 15"], viewport: { width, height }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      localStorage.setItem("steakout-demo-user", "demo-scout-1");
      localStorage.setItem("steakout.installDismissedAt", String(Date.now()));
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name });
    const reachable = async (name) => {
      await expect(button(name)).toBeVisible();
      assert(
        await button(name).evaluate((el) => {
          const box = el.getBoundingClientRect();
          return box.bottom <= innerHeight && el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
        String(name) + " is covered",
      );
    };
    await page.goto(base.href, { waitUntil: "networkidle" });
    await expect(page.getByText(/Baltimore demo/).filter({visible:true}).first()).toBeVisible();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 15000 });
    await page.getByRole("link", { name: "Scout it" }).first().click();
    await reachable(/Start when/);
    await context.setOffline(true);
    const match = page.locator("#match");
    await match.selectOption("2026demo_qm20");
    await expect(page.getByText(/C Company/).first()).toBeVisible();
    assert(page.url().includes("station=blue3"));
    await match.selectOption("2026demo_qm19");
    await button(/Start when/).click();
    await button(/Mark shooting spot/).click();
    await page.keyboard.down("1");
    await page.waitForTimeout(450);
    await button(/^Flip$/).click();
    await page.waitForTimeout(1200);
    await page.keyboard.up("1");
    const shot = await button(/Undo Shot/).innerText();
    assert(Number(shot.match(/([\d.]+) s/)?.[1]) >= 1.5, shot);
    await button(/Hide field/).click();
    for (const phase of ["Transition", "Shift 1", "Shift 2", "Shift 3", "Shift 4"]) {
      await button(new RegExp("Start " + phase)).click();
      await expect(button(/Level|Climb failed/)).toHaveCount(0);
    }
    await button(/Start End game/).click();
    await reachable(/Level 3/);
    await button(/Level 3/).click();
    await button(/^Done$/).click();
    await expect(button(/^Submit$/)).toBeDisabled();
    const pick = button(width === 375 ? /Not sure/ : /1111/);
    await pick.click();
    await expect(page.getByText("Alliance before this report")).toBeVisible();
    await page.locator("textarea").fill("Check endgame");
    await reachable(/^Submit$/);
    await page.reload();
    await button(/Resume/).click();
    await expect(pick).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("textarea")).toHaveValue("Check endgame");
    await button(/^Submit$/).click();
    await page.getByText(/Show QR to head/).click();
    await expect(page.locator("details svg").first()).toBeVisible();
    await button(/Next match/).click();
    await expect(match).toHaveValue("2026demo_qm20");
    await expect(page.getByText(/C Company/).first()).toBeVisible();
    await page.goto(new URL("/tools?view=reports", base).href);
    await expect(page.getByText(width === 375 ? /Alliance choice · Not sure/ : /Alliance choice · 1111/).first()).toBeVisible();
    assert.deepEqual(errors, []);
    console.log(width + " × " + height + " offline scout flow passed");
    await context.close();
  }
} finally {
  await browser.close();
}
