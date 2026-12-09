import { expect, test, type Page } from "@playwright/test";
import { buildInquiryHarness, mountInquiryHarness } from "./helpers/conversation-inquiry-harness";

test.beforeAll(buildInquiryHarness);
const details = (page: Page) => page.getByTestId("professional-offer-details");
const panel = (page: Page) => page.getByTestId("messages-inbox-overlay");
async function openOffer(page: Page, lang = "en", width = 1366) {
  await page.setViewportSize({ width, height: 900 });
  await mountInquiryHarness(page, `a11y&lang=${lang}`);
  await page.evaluate("updateUi({initiators:false});histories['old-thread']=[{id:'offer-message',senderUserId:'provider',content:'Inquiry',sentAt:'2026-11-27T10:00:00Z',contextOfferId:'handoff-offer',contextTitle:'Offer',contextItemAvailable:true}];inbox.openInbox('old-thread')");
  await expect(panel(page).locator("textarea")).toBeEnabled();
  await panel(page).locator("textarea").fill("Preserved original draft");
  await panel(page).locator('a[href*="handoff-offer"]').first().click();
  await expect(details(page).getByTestId("offer-inquiry-button")).toBeEnabled();
}
async function start(page: Page) {
  await details(page).getByTestId("offer-inquiry-button").click();
  await expect.poll(() => page.evaluate("calls.length")).toBe(1);
}
for (const lang of ["ar", "en"]) for (const width of [390, 1366]) for (const target of ["old-thread", "new-thread"]) {
  test(`${lang} ${width}px: successful inquiry hands the modal to ${target}`, async ({ page }) => {
    await openOffer(page, lang, width); await start(page);
    await page.evaluate(target => (window as unknown as { calls: Array<{ succeed(id: string): void }> }).calls[0].succeed(target), target);
    await expect(details(page)).toHaveCount(0);
    await expect(panel(page).locator("textarea")).toBeEnabled();
    if (target === "old-thread") await expect(panel(page).locator("textarea")).toBeFocused();
    else {
      // A different thread can still be loading at handoff. Its dismissal is
      // the safe initial focus target; the ready composer must remain reachable.
      expect(await panel(page).evaluate(node => node.contains(document.activeElement))).toBe(true);
      for (let step = 0; step < 8 && !(await panel(page).locator("textarea").evaluate(node => node === document.activeElement)); step++) await page.keyboard.press("Tab");
      await expect(panel(page).locator("textarea")).toBeFocused();
    }
    await expect.poll(() => page.evaluate("view().conversationId")).toBe(target);
    expect(await page.evaluate("context().target")).toEqual({ kind: "offer", id: "handoff-offer" });
    if (target === "old-thread") await expect(panel(page).locator("textarea")).toHaveValue("Preserved original draft");
    else {
      await page.evaluate("inbox.selectConversation('old-thread')");
      await expect(panel(page).locator("textarea")).toHaveValue("Preserved original draft");
    }
    await page.keyboard.press("Escape"); await expect(panel(page)).toHaveCount(0);
  });
}
test("failed primary keeps the offer and exact retry closes it only on success", async ({ page }) => {
  await openOffer(page); await start(page); await page.evaluate("calls[0].fail(500)");
  await expect(details(page).getByRole("alert")).toBeVisible();
  await details(page).getByTestId("post-inquiry-retry").click();
  await expect.poll(() => page.evaluate("calls.length")).toBe(2);
  expect(await page.evaluate("calls[1].path")).toBe("/offers/handoff-offer/conversation");
  await page.evaluate("calls[1].succeed('old-thread')");
  await expect(details(page)).toHaveCount(0); await expect(panel(page).locator("textarea")).toBeFocused();
});
for (const transition of ["logout()", "login('account-B')", "logout();login('account-A')"]) {
  test(`late primary cannot hand off after ${transition}`, async ({ page }) => {
    await openOffer(page); await page.evaluate("window.ignoreAbort=true"); await start(page);
    await page.evaluate(transition); await page.evaluate("calls[0].succeed('obsolete-thread')");
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe(null);
    await expect(panel(page)).toHaveCount(0);
  });
}
test("dismissed offer cannot close its replacement or reopen the conversation", async ({ page }) => {
  await openOffer(page); await page.evaluate("window.ignoreAbort=true"); await start(page);
  await page.keyboard.press("Escape"); await expect(details(page)).toHaveCount(0);
  await panel(page).locator('a[href*="handoff-offer"]').first().click();
  await expect(details(page)).toBeVisible(); await page.evaluate("calls[0].succeed('obsolete-thread')");
  await expect(details(page)).toBeVisible(); expect(await page.evaluate("inbox.selectedId")).toBe("old-thread");
});
test("a newer inquiry supersedes the dialog request and rapid clicks cannot duplicate it", async ({ page }) => {
  await openOffer(page); await page.evaluate("updateUi({initiators:true});window.ignoreAbort=true"); await start(page);
  await expect(details(page).getByTestId("offer-inquiry-button")).toBeDisabled();
  await details(page).getByTestId("offer-inquiry-button").evaluate(button => (button as HTMLButtonElement).click());
  expect(await page.evaluate("calls.length")).toBe(1);
  await page.evaluate("void starts.two('post','newest-post')"); await expect.poll(() => page.evaluate("calls.length")).toBe(2);
  await page.evaluate("calls[0].succeed('obsolete-thread')");
  await expect(details(page)).toBeVisible(); expect(await page.evaluate("inbox.selectedId")).toBe("old-thread");
  await page.evaluate("calls[1].succeed('new-thread')");
  await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("new-thread");
  // The newer selected thread legitimately removes the old context card and
  // its dialog. The stale success above must neither close it early nor win.
  await expect(details(page)).toHaveCount(0);
  expect(await page.evaluate("context().target")).toEqual({ kind: "post", id: "newest-post" });
});
test("real page and widget share the same conversation draft without sharing DOM IDs or other-account drafts", async ({ page }) => {
  await mountInquiryHarness(page, "a11y&lang=en");
  await page.evaluate("updateUi({path:'/profile/messages',initiators:false});inbox.selectConversation('old-thread')");
  const pageField = page.locator("textarea").first(); await expect(pageField).toBeEnabled(); await pageField.fill("Shared draft A");
  await page.getByTestId("navbar-messages-trigger").click(); const widgetField = panel(page).locator("textarea");
  await expect(widgetField).toHaveValue("Shared draft A");
  expect(await pageField.getAttribute("id")).not.toBe(await widgetField.getAttribute("id"));
  await widgetField.fill("Updated shared draft"); await expect(pageField).toHaveValue("Updated shared draft");
  await page.evaluate("inbox.selectConversation('new-thread')"); await expect(widgetField).toHaveValue("");
  await page.evaluate("inbox.selectConversation('old-thread')"); await expect(widgetField).toHaveValue("Updated shared draft");
  await page.evaluate("logout();login('account-B');inbox.openInbox('old-thread')");
  await expect.poll(() => page.evaluate("inbox.draft")).not.toBe("Updated shared draft");
});
