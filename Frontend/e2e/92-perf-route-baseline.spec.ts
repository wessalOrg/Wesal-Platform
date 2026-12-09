import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/**
 * Expanded route performance baseline on isolated 3078.
 * Collects Navigation Timing, paint, resource transfer estimates, long-task
 * proxies via PerformanceObserver where available. Not a Lighthouse claim.
 */
test("collect expanded route navigation baseline metrics", async ({ page }) => {
  // Prefer production `next start` on 3079 when available; 3078 may be a thin proxy shell.
  const origin = process.env.WESAL_PERF_ORIGIN || "http://127.0.0.1:3079";
  const routes = [
    "/",
    "/halls",
    "/discover",
    "/login",
    "/posts-and-offers",
    "/help",
    "/faq",
  ] as const;
  const samples: Array<Record<string, unknown>> = [];

  await page.addInitScript(() => {
    (window as unknown as { __longTasks: number[] }).__longTasks = [];
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          (window as unknown as { __longTasks: number[] }).__longTasks.push(
            Math.round(entry.duration),
          );
        }
      });
      observer.observe({ type: "longtask", buffered: true } as PerformanceObserverInit);
      (window as unknown as { __longTaskObserver: PerformanceObserver }).__longTaskObserver =
        observer;
    } catch {
      /* longtask not supported */
    }
  });

  for (const route of routes) {
    const started = Date.now();
    await page.goto(`${origin}${route}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForTimeout(2000);
    const metrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0] as
        | PerformanceNavigationTiming
        | undefined;
      const paint = performance.getEntriesByType("paint");
      const fcp = paint.find((entry) => entry.name === "first-contentful-paint");
      const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      const transfer = resources.reduce(
        (sum, entry) => sum + (entry.transferSize || 0),
        0,
      );
      const encoded = resources.reduce(
        (sum, entry) => sum + (entry.encodedBodySize || 0),
        0,
      );
      const jsResources = resources.filter((entry) =>
        /\.js(\?|$)/i.test(entry.name) || entry.initiatorType === "script",
      );
      const cssResources = resources.filter((entry) =>
        /\.css(\?|$)/i.test(entry.name) || entry.initiatorType === "link",
      );
      const lcpEntries = performance.getEntriesByType(
        "largest-contentful-paint",
      ) as PerformanceEntry[];
      const lcp = lcpEntries.length
        ? Math.round(lcpEntries[lcpEntries.length - 1]!.startTime)
        : null;
      const longTasks =
        (window as unknown as { __longTasks?: number[] }).__longTasks ?? [];
      return {
        domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadEvent: nav ? Math.round(nav.loadEventEnd) : null,
        responseEnd: nav ? Math.round(nav.responseEnd) : null,
        fcp: fcp ? Math.round(fcp.startTime) : null,
        lcp,
        resourceCount: resources.length,
        transferBytes: transfer,
        encodedBytes: encoded,
        jsCount: jsResources.length,
        jsTransferBytes: jsResources.reduce((s, e) => s + (e.transferSize || 0), 0),
        cssCount: cssResources.length,
        cssTransferBytes: cssResources.reduce((s, e) => s + (e.transferSize || 0), 0),
        longTaskCount: longTasks.length,
        longTaskTotalMs: longTasks.reduce((s, n) => s + n, 0),
        longTaskMaxMs: longTasks.length ? Math.max(...longTasks) : 0,
      };
    });
    samples.push({
      path: route,
      viewport: await page.viewportSize(),
      wallNavMs: Date.now() - started,
      ...metrics,
    });
  }

  // Mobile viewport warm sample for home
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileStarted = Date.now();
  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(2000);
  const mobile = await page.evaluate(() => {
    const paint = performance.getEntriesByType("paint");
    const fcp = paint.find((entry) => entry.name === "first-contentful-paint");
    const lcpEntries = performance.getEntriesByType(
      "largest-contentful-paint",
    ) as PerformanceEntry[];
    return {
      fcp: fcp ? Math.round(fcp.startTime) : null,
      lcp: lcpEntries.length
        ? Math.round(lcpEntries[lcpEntries.length - 1]!.startTime)
        : null,
    };
  });
  samples.push({
    path: "/",
    viewport: { width: 390, height: 844 },
    wallNavMs: Date.now() - mobileStarted,
    note: "mobile-warm-home",
    ...mobile,
  });

  expect(samples.length).toBeGreaterThanOrEqual(routes.length);
  const outDir = path.join(process.cwd(), "test-results");
  fs.mkdirSync(outDir, { recursive: true });
  const payload = {
    collectedAt: new Date().toISOString(),
    server: origin,
    note: "Production next start baseline when origin is 3079; not a production-user / CDN claim",
    samples,
  };
  fs.writeFileSync(
    path.join(outDir, "perf-route-baseline-expanded-2026-12-05.json"),
    JSON.stringify(payload, null, 2),
    "utf8",
  );
});
