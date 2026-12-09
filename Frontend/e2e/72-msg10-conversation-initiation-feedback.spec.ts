import { test, expect, type Page } from "@playwright/test";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";
import { buildInquiryHarness, mountInquiryHarness, settleInquiry, startInquiry } from "./helpers/conversation-inquiry-harness";

test.beforeAll(buildInquiryHarness);
async function menu(page: Page, query = "lang=en", provider = "") {
  await mountInquiryHarness(page, query);
  await page.evaluate(provider => (window as unknown as { updateUi: (value: unknown) => void }).updateUi({ menu: true, menuProvider: provider }), provider);
  await page.getByTestId("post-actions-menu-trigger").click();
  await page.getByTestId("post-menu-message-page").click();
  await expect.poll(() => page.evaluate("calls.length")).toBe(1);
}
async function fail(page: Page, index: number, status = 500) {
  await page.evaluate(({ index, status }) => (window as unknown as { calls: Array<{ fail: (status: number) => void }> }).calls[index].fail(status), { index, status });
}
const feedback = (page: Page) => page.getByTestId("post-inquiry-feedback");

test("MSG10 loading remains visible after action menu closes", async ({ page }) => {
  await menu(page); await expect(page.getByTestId("post-actions-menu")).toHaveCount(0);
  await expect(feedback(page).getByRole("status")).toBeVisible();
  await expect(page.getByTestId("post-actions-menu-trigger")).toHaveAttribute("aria-busy", "true");
  await settleInquiry(page, 0); await expect(feedback(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("old-thread");
});
for (const lang of ["ar", "en"] as const) for (const status of [0, 403, 404, 500])
  test(`MSG10 ${lang} ${status || 'network'}: visible failure and explicit exact-content retry`, async ({ page }) => {
    await menu(page, "lang=" + lang); await fail(page, 0, status);
    await expect(feedback(page).getByRole("alert")).toBeVisible();
    await expect(feedback(page)).not.toContainText("Technical backend detail");
    expect(await page.evaluate("calls.length")).toBe(1);
    await feedback(page).getByRole("button", { name: (lang === "ar" ? ar : en)["common.retry"], exact: true }).click();
    await expect.poll(() => page.evaluate("calls.length")).toBe(2);
    expect(await page.evaluate("calls.map(x=>x.path)")).toEqual(["/posts/menu-post/conversation", "/posts/menu-post/conversation"]);
    await settleInquiry(page, 1); await expect(feedback(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("old-thread");
  });
test("MSG10 retry keeps the original provider even if presentation props change", async ({ page }) => {
  await menu(page, "lang=en", "provider-original"); await fail(page, 0);
  await expect(feedback(page).getByRole("alert")).toBeVisible();
  await page.evaluate("updateUi({menuProvider:'different-provider'})");
  await page.getByTestId("post-inquiry-retry").click(); await expect.poll(() => page.evaluate("calls.length")).toBe(2);
  expect(await page.evaluate("calls.map(x=>x.path)")).toEqual(["/professionals/provider-original/conversations", "/professionals/provider-original/conversations"]);
  await settleInquiry(page, 1);
});
test("MSG10 REC02 fast opening ignores background linking failure", async ({ page }) => {
  await menu(page, "lang=en", "provider-original"); await settleInquiry(page, 0);
  await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("old-thread");
  await expect.poll(() => page.evaluate("calls.length")).toBe(2);
  await fail(page, 1); await expect(feedback(page)).toHaveCount(0);
  await expect(page.getByTestId("post-inquiry-retry")).toHaveCount(0);
  expect(await page.evaluate("inbox.selectedId")).toBe("old-thread");
});
test("MSG10 reopening the menu during a request cannot submit twice", async ({ page }) => {
  await menu(page); await page.getByTestId("post-actions-menu-trigger").click();
  await expect(page.getByTestId("post-menu-message-page")).toBeDisabled();
  expect(await page.evaluate("calls.length")).toBe(1); await settleInquiry(page, 0);
});
test("MSG10 authentication rejection preserves login navigation without retry feedback", async ({ page }) => {
  await menu(page); await fail(page, 0, 401);
  await expect.poll(() => page.evaluate("navigations.some(x=>x.startsWith('/login?'))")).toBe(true);
  await expect(feedback(page)).toHaveCount(0); expect(await page.evaluate("inbox.isOpen")).toBe(false);
});
test("MSG10 invalid successful response never opens an invalid conversation", async ({ page }) => {
  await menu(page); await settleInquiry(page, 0, "");
  await expect(feedback(page).getByRole("alert")).toBeVisible(); expect(await page.evaluate("inbox.isOpen")).toBe(false);
});
for (const transition of ["logout()", "login('account-B')", "logout();login('account-A')", "login('account-A','RegisteredUser','renewed')", "updateUi({menu:false})"])
  test(`MSG10 old failure is discarded after ${transition}`, async ({ page }) => {
    await menu(page, "lang=en&ignore-abort"); await page.evaluate(transition); await fail(page, 0);
    await expect(feedback(page)).toHaveCount(0); expect(await page.evaluate("navigations.length")).toBe(0);
  });
test("MSG10 retained retry cannot dispatch after account switching", async ({ page }) => {
  await menu(page); await fail(page, 0); await expect(feedback(page).getByRole("alert")).toBeVisible();
  await page.evaluate("login('account-B')"); await expect(feedback(page)).toHaveCount(0);
  expect(await page.evaluate("calls.length")).toBe(1);
});
test("MSG10 latest content wins over a delayed old error and hides obsolete feedback", async ({ page }) => {
  await menu(page, "lang=en&ignore-abort");
  await page.evaluate("updateUi({menuPost:'new-post'})"); await page.getByTestId("post-actions-menu-trigger").click();
  await expect(page.getByTestId("post-menu-message-page")).toBeEnabled(); await page.getByTestId("post-menu-message-page").click();
  await expect.poll(() => page.evaluate("calls.length")).toBe(2); await settleInquiry(page, 1, "new-thread"); await fail(page, 0);
  await expect(feedback(page)).toHaveCount(0); expect(await page.evaluate("inbox.selectedId")).toBe("new-thread");
});
for (const kind of ["post", "offer", "profile"]) test(`MSG10 ${kind}: shared feedback retries exact target and preserves draft/context`, async ({ page }) => {
  await mountInquiryHarness(page, "lang=en&feedback");
  if (kind === "profile") {
    await page.evaluate("inbox.openInbox('old-thread','Existing profile draft')");
    await expect(page.locator("textarea")).toHaveValue("Existing profile draft");
    await page.evaluate("inbox.closeInbox()");
    await expect(page.locator("textarea")).toHaveCount(0);
  }
  await startInquiry(page, kind, "original-target"); await fail(page, 0, 403);
  const initiator = page.getByTestId("initiator-one"); await expect(initiator.getByRole("alert")).toBeVisible();
  await initiator.getByTestId("post-inquiry-retry").click(); await expect.poll(() => page.evaluate("calls.length")).toBe(2);
  const prefix = kind === "profile" ? "professionals" : kind + "s";
  expect(await page.evaluate("calls.map(x=>x.path)")).toEqual([`/${prefix}/original-target/${kind === "profile" ? "conversations" : "conversation"}`, `/${prefix}/original-target/${kind === "profile" ? "conversations" : "conversation"}`]);
  await settleInquiry(page, 1); await expect(page.locator("textarea")).toHaveValue(kind === "profile" ? "Existing profile draft" : "Draft original-target");
});
for (const lang of ["ar", "en"]) for (const width of [390, 768, 1366]) test(`MSG10 ${lang} ${width}px: keyboard-accessible feedback survives menu closure`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await menu(page, "lang=" + lang); await fail(page, 0);
  const retry = page.getByTestId("post-inquiry-retry"); await expect(retry).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
  await retry.focus(); await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate("calls.length")).toBe(2); await settleInquiry(page, 1);
  expect(await page.evaluate("document.documentElement.dir")).toBe(lang === "ar" ? "rtl" : "ltr");
});

test("MSG10 an old retry callback cannot dispatch a newer failed inquiry", async ({ page }) => {
  await mountInquiryHarness(page, "lang=en&feedback"); await startInquiry(page, "post", "first-post"); await fail(page, 0);
  const initiator = page.getByTestId("initiator-one"); await expect(initiator.getByRole("alert")).toBeVisible();
  await page.evaluate("window.oldRetry=retries.one");
  await startInquiry(page, "post", "second-post"); await fail(page, 1); await expect(initiator.getByRole("alert")).toBeVisible();
  await page.evaluate("void oldRetry()"); expect(await page.evaluate("calls.length")).toBe(2);
  await initiator.getByTestId("post-inquiry-retry").click(); await expect.poll(() => page.evaluate("calls.length")).toBe(3);
  expect(await page.evaluate("calls.map(x=>x.path)")).toEqual(["/posts/first-post/conversation", "/posts/second-post/conversation", "/posts/second-post/conversation"]);
  await settleInquiry(page, 2);
});
