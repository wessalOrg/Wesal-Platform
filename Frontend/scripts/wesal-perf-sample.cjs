const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const samples = [];
  for (const path of ["/", "/halls", "/discover", "/login"]) {
    const url = "http://127.0.0.1:3078" + path;
    const start = Date.now();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(1500);
    const metrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const paint = performance.getEntriesByType("paint");
      const fcp = paint.find((p) => p.name === "first-contentful-paint");
      return {
        domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadEvent: nav ? Math.round(nav.loadEventEnd) : null,
        fcp: fcp ? Math.round(fcp.startTime) : null,
        transferSize: nav ? nav.transferSize : null,
      };
    });
    samples.push({ path, wallNavMs: Date.now() - start, ...metrics });
  }
  console.log(JSON.stringify({ collectedAt: new Date().toISOString(), server: "127.0.0.1:3078", note: "dev/isolated server timings; not claimed as prod Lighthouse", samples }, null, 2));
  await browser.close();
})().catch((e) => { console.error(String(e)); process.exit(1); });
