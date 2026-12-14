/**
 * Task 8 browser timezone checks for Event Request date-only formatting.
 * Run: node scripts/verify-event-request-timezones.mjs
 */
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const bundle = (
  await build({
    stdin: {
      resolveDir: root,
      loader: "ts",
      contents: `
        export { formatEventRequestDateOnly, parseLocalIsoDate, toLocalIsoDate, validateEventRequestCoreFields } from "./src/lib/event-request-validation.ts";
      `,
    },
    bundle: true,
    write: false,
    format: "iife",
    globalName: "ERDate",
    platform: "browser",
  })
).outputFiles[0].text;

const timezones = [
  "Asia/Gaza",
  "UTC",
  "America/Los_Angeles",
  "Pacific/Auckland",
];

const dates = [
  "2026-12-25",
  "2026-12-31",
  "2027-01-01",
  "2024-02-29",
  "2026-03-01",
];

const browser = await chromium.launch({ channel: "chrome" });
const results = [];

for (const tz of timezones) {
  const page = await browser.newPage({ timezoneId: tz });
  await page.setContent("<html><body></body></html>");
  await page.addScriptTag({ content: bundle });
  const sample = await page.evaluate((isoDates) => {
    const {
      formatEventRequestDateOnly,
      parseLocalIsoDate,
      toLocalIsoDate,
      validateEventRequestCoreFields,
    } = window.ERDate;
    const out = [];
    for (const iso of isoDates) {
      const parsed = parseLocalIsoDate(iso);
      out.push({
        iso,
        roundTrip: parsed ? toLocalIsoDate(parsed) : null,
        ar: formatEventRequestDateOnly(iso, "ar"),
        en: formatEventRequestDateOnly(iso, "en"),
      });
    }
    const today = toLocalIsoDate(new Date());
    const past = validateEventRequestCoreFields(
      { fullName: "Ahmed", eventDate: "2000-01-01", eventTypeId: "x" },
      new Set(["x"]),
      new Date(),
    );
    const todayOk = validateEventRequestCoreFields(
      { fullName: "Ahmed", eventDate: today, eventTypeId: "x" },
      new Set(["x"]),
      new Date(),
    );
    return { out, today, pastBlocked: Boolean(past.eventDate), todayOk: !todayOk.eventDate };
  }, dates);

  for (const row of sample.out) {
    if (row.iso === "2024-02-29") {
      assert.equal(row.roundTrip, "2024-02-29", `${tz} leap round-trip`);
      assert.equal(row.en, "2/29/2024", `${tz} leap en`);
    } else if (row.iso !== "2025-02-29") {
      assert.equal(row.roundTrip, row.iso, `${tz} ${row.iso} no day shift`);
    }
    assert.ok(row.ar && row.en, `${tz} localized`);
  }
  assert.equal(sample.pastBlocked, true, `${tz} past blocked`);
  assert.equal(sample.todayOk, true, `${tz} today ok`);
  results.push({ tz, today: sample.today, samples: sample.out.length });
  await page.close();
}

await browser.close();
console.log("verify-event-request-timezones: ok");
console.log(JSON.stringify(results));
