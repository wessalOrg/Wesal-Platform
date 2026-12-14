/**
 * One-off visual check for Event Request card S-curve (desktop).
 * Run: node scripts/screenshot-event-request-design.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets",
);
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "event-request-design-pw.png");

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://localhost:3000/#event-request", {
  waitUntil: "networkidle",
  timeout: 60_000,
});
await page.waitForSelector('[data-testid="event-request-card"]', {
  timeout: 30_000,
});
const card = page.locator('[data-testid="event-request-card"]');
await card.scrollIntoViewIfNeeded();
await page.waitForTimeout(900);
await card.screenshot({ path: out });

const media = await page.evaluate(() => {
  const m = document.querySelector(".event-request-media");
  const f = document.querySelector(".event-request-media-frame");
  if (!m || !f) return null;
  const cs = getComputedStyle(m);
  const fcs = getComputedStyle(f);
  return {
    display: cs.display,
    w: Math.round(m.getBoundingClientRect().width),
    h: Math.round(m.getBoundingClientRect().height),
    z: cs.zIndex,
    maskOn: Boolean(fcs.maskImage || fcs.webkitMaskImage),
  };
});

console.log(JSON.stringify({ out, media }, null, 2));
await browser.close();
