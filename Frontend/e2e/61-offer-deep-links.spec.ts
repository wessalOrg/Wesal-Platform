import { expect, test, type Page } from "@playwright/test";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";

// Real Next.js navigation against the frontend server; all backend traffic is mocked.
async function setup(page: Page, lang: "ar" | "en" = "en") {
  const reads: string[] = [];
  await page.addInitScript(lang => {
    localStorage.setItem("wesal_ui_lang", lang);
    sessionStorage.removeItem("wesal-access-token"); sessionStorage.removeItem("wesal_auth");
  }, lang);
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body),
      headers: { "access-control-allow-origin": "*" } });
    if (url.pathname.startsWith("/hubs/")) return json({}, 404);
    if (!url.pathname.startsWith("/api/v1/")) return ["localhost", "127.0.0.1"].includes(url.hostname) ? route.continue() : route.abort();
    if (route.request().method() === "OPTIONS") return json({});
    const path = url.pathname.slice(7);
    if (path === "/session") return json({ isAuthenticated: false });
    if (path === "/language") return json({ language: lang });
    if (path === "/discover" || path === "/search") return json({ items: [], pageNumber: 1, pageSize: 12, totalCount: 0, totalPages: 0 });
    if (path.startsWith("/offers/")) {
      const id = decodeURIComponent(path.slice(8)); reads.push(id);
      if (id === "deleted") return json({ title: "Unavailable" }, 404);
      return json({ id, ownerUserId: "professional", content: `Deep link exact ${id}`, oldPrice: 200, offerPrice: 100,
        startsAt: "2020-01-01T00:00:00Z", endsAt: "2099-01-01T00:00:00Z", stoppedAt: null, images: [] });
    }
    return json({});
  });
  return reads;
}

test("T19 real legacy Discover navigation keeps the exact offer ID", async ({ page }) => {
  const reads = await setup(page);
  await page.goto("/discover?offer=legacy-exact&filter=Offers");
  await expect(page).toHaveURL(/\/posts-and-offers\?offer=legacy-exact$/);
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Deep link exact legacy-exact");
  expect(reads.length).toBeGreaterThan(0); expect(reads.every(id => id === "legacy-exact")).toBe(true);
});

test("T20 direct offer deep link survives a real browser reload, independently of the empty feed", async ({ page }) => {
  const reads = await setup(page);
  await page.goto("/posts-and-offers?offer=outside-page-99&q=preserved");
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Deep link exact outside-page-99");
  await page.reload();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Deep link exact outside-page-99");
  expect(reads.length).toBeGreaterThanOrEqual(2); expect(reads.every(id => id === "outside-page-99")).toBe(true);
  await page.keyboard.press("Escape"); await expect(page.getByTestId("professional-offer-details")).toHaveCount(0);
  await expect(page).toHaveURL(/\/posts-and-offers\?q=preserved$/);
});

test("T20/T27 browser back and forward preserve route history and the referenced offer", async ({ page }) => {
  await setup(page); await page.goto("/discover?filter=Halls");
  await expect(page.getByTestId("professional-offer-details")).toHaveCount(0);
  await page.goto("/posts-and-offers?offer=history-offer");
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Deep link exact history-offer");
  await page.goBack(); await expect(page).toHaveURL(/\/discover\?filter=Halls$/);
  await expect(page.getByTestId("professional-offer-details")).toHaveCount(0);
  await page.goForward();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Deep link exact history-offer");
});

for (const lang of ["ar", "en"] as const) {
  test(`T22/T26 ${lang}: unavailable deep link remains localized and closable`, async ({ page }) => {
    await setup(page, lang); await page.goto("/posts-and-offers?offer=deleted");
    const catalog = lang === "ar" ? ar : en;
    const dialog = page.getByTestId("professional-offer-details");
    await expect(dialog.getByRole("alert")).toHaveText(catalog["offers.errors.notFound"]);
    await expect(page.getByTestId("professional-offer-full-text")).toHaveCount(0);
    await dialog.getByRole("button", { name: catalog["common.close"], exact: true }).click();
    await expect(page).toHaveURL(/\/posts-and-offers$/);
  });
}
