import { test, expect, type Page } from "@playwright/test";
import { buildInquiryHarness, mountInquiryHarness } from "./helpers/conversation-inquiry-harness";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";
import { mountProductionMessaging } from "./helpers/messaging-accessibility-production";

test.beforeAll(buildInquiryHarness);
async function ready(page: Page, query = "") {
  await mountInquiryHarness(page, "a11y&" + (query || "lang=en"));
  await page.evaluate("updateUi({initiators:false})");
}
test("MSG14 keyboard opening moves focus inside the conversation panel", async ({ page }) => {
  await ready(page);
  await page.getByTestId("navbar-messages-trigger").focus(); await page.keyboard.press("Enter");
  await expect(page.getByTestId("messages-inbox-overlay")).toBeVisible();
  await expect(page.getByTestId("messages-inbox-close")).toBeFocused();
});

const panel = (page: Page) => page.getByTestId("messages-inbox-overlay");
async function open(page: Page, id = "old-thread") {
  await page.getByTestId("navbar-messages-trigger").focus(); await page.keyboard.press("Enter");
  await page.evaluate(id => (window as unknown as { inbox: { selectConversation(id: string): void } }).inbox.selectConversation(id), id);
  await expect(panel(page).locator("textarea")).toBeEnabled();
}
for (const lang of ["ar", "en"]) for (const width of [390, 768, 1366]) test(`MSG14 ${lang} ${width}px: modal keyboard scope and safe return`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await ready(page, `lang=${lang}`); await open(page);
  await expect(page.getByRole("dialog")).toHaveAccessibleName((lang === "ar" ? ar : en)["messages.inboxTitle"]);
  await expect(page.getByTestId("messages-inbox-close")).toBeFocused();
  await expect(panel(page).locator('button[type="submit"]')).toBeDisabled();
  const first = page.getByTestId("messages-inbox-resize"), last = panel(page).locator("textarea");
  await first.focus(); await page.keyboard.press("Shift+Tab"); await expect(last).toBeFocused();
  await page.keyboard.press("Tab"); await expect(first).toBeFocused();
  await page.getByTestId("background-after").evaluate(node => node.focus());
  expect(await panel(page).evaluate(node => node.contains(document.activeElement))).toBe(true);
  await expect.poll(() => page.getByTestId("background-before").evaluate(node => Boolean(node.closest("[inert]")))).toBe(true);
  await page.keyboard.press("Escape"); await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId("navbar-messages-trigger")).toBeFocused();
  await expect(page.getByTestId("navbar-messages-trigger")).toHaveAttribute("aria-expanded", "false");
  await expect.poll(() => page.getByTestId("background-before").evaluate(node => Boolean(node.closest("[inert]")))).toBe(false);
});

test("MSG14 drafts and focus survive switching, realtime messages and resizing", async ({ page }) => {
  await ready(page); await open(page); const field = panel(page).locator("textarea");
  await field.fill("Draft old"); await page.evaluate("inbox.selectConversation('new-thread')");
  await field.fill("Draft new"); await page.evaluate("inbox.selectConversation('old-thread')");
  await expect(field).toHaveValue("Draft old"); await field.focus();
  await page.evaluate("deliver({conversationId:'old-thread',message:{id:'incoming-focus',senderUserId:'provider',content:'Realtime content',sentAt:'2026-11-29T10:00:00Z'}})");
  await expect(panel(page).getByTestId("message-thread-body")).toContainText("Realtime content");
  await expect(field).toBeFocused(); await expect(field).toHaveValue("Draft old");
  await page.setViewportSize({ width: 390, height: 844 }); await expect(field).toBeFocused();
  await page.keyboard.press("Escape"); await open(page); await expect(field).toHaveValue("Draft old");
});

for (const state of ["loading", "error", "empty"]) test(`MSG14 ${state} thread keeps a reachable dismissal`, async ({ page }) => {
  await ready(page); await page.evaluate("window.holdThread=true");
  await page.getByTestId("navbar-messages-trigger").click(); await page.evaluate("inbox.selectConversation('old-thread')");
  await expect(panel(page).getByTestId("thread-loading")).toBeVisible();
  if (state !== "loading") {
    await expect.poll(() => page.evaluate("threadCalls.length")).toBeGreaterThan(0);
    await page.evaluate(state => { const w = window as unknown as { threadCalls: Array<{ fail(): void; succeed(): void }> }; if (state === "error") w.threadCalls.at(-1)!.fail(); else w.threadCalls.at(-1)!.succeed(); }, state);
    await expect(panel(page).getByTestId(state === "error" ? "thread-error" : "thread-empty")).toBeVisible();
  }
  await expect(page.getByTestId("messages-inbox-close")).toBeFocused();
  await page.keyboard.press("Escape"); await expect(panel(page)).toHaveCount(0);
});

for (const alter of ["updateUi({trigger:false})", "document.querySelector('[data-testid=navbar-messages-trigger]').hidden=true", "document.querySelector('[data-testid=navbar-messages-trigger]').remove()"])
  test(`MSG14 missing or hidden trigger is safe: ${alter}`, async ({ page }) => {
    await ready(page); await open(page); await page.evaluate(alter); await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await page.evaluate("document.activeElement.isConnected && !document.activeElement.closest('[hidden],[inert]')")).toBe(true);
  });

for (const action of ["logout()", "login('account-B')", "logout();login('account-A')", "updateUi({panel:false})", "unmountWorkspace()"])
  test(`MSG14 cleanup releases focus, scroll and background state after ${action}`, async ({ page }) => {
    await ready(page); await open(page); await page.evaluate(action); await expect(panel(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate("document.querySelectorAll('[inert]').length")).toBe(0);
    await expect.poll(() => page.evaluate("document.body.classList.contains('wesal-scroll-locked')")).toBe(false);
  });

for (const state of ["loading", "ready", "error"]) test(`MSG14 nested offer ${state}: Escape closes the child first`, async ({ page }) => {
  await ready(page);
  await page.evaluate("window.deferOffers=true;window.histories['old-thread']=[{id:'offer-message',senderUserId:'provider',content:'Offer inquiry',sentAt:'2026-11-27T10:00:00Z',contextOfferId:'offer-focus',contextTitle:'Offer',contextItemAvailable:true}]");
  await open(page); const link = panel(page).locator('a[href*="offer-focus"]').first();
  await panel(page).locator("textarea").fill("Draft beneath offer");
  await link.click(); const details = page.getByTestId("professional-offer-details"); await expect(details).toBeVisible();
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  if (state !== "loading") {
    await expect.poll(() => page.evaluate("offerCalls.length")).toBe(1);
    await page.evaluate(state => { const w = window as unknown as { offerCalls: Array<{ fail(): void; succeed(): void }> }; if (state === "error") w.offerCalls[0].fail(); else w.offerCalls[0].succeed(); }, state);
    await expect(details.locator(state === "error" ? '[role="alert"]' : '[data-testid="professional-offer-full-text"]')).toBeVisible();
  }
  const close = details.getByRole("button", { name: "Close", exact: true });
  await close.focus(); await page.keyboard.press("Shift+Tab"); expect(await details.evaluate(node => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Tab"); await expect(close).toBeFocused();
  await page.keyboard.press("Escape"); await expect(details).toHaveCount(0); await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator("textarea")).toHaveValue("Draft beneath offer");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe("old-thread");
  await expect(link).toBeFocused(); await page.keyboard.press("Escape"); await expect(panel(page)).toHaveCount(0);
});

test("MSG14 chat image dialog takes precedence and restores the image trigger", async ({ page }) => {
  await ready(page); await page.evaluate("window.histories['old-thread']=[{id:'image-message',senderUserId:'provider',content:'https://example.com/photo.jpg',sentAt:'2026-11-27T10:00:00Z'}]");
  await open(page); const image = panel(page).locator('button:has(img)').first(); await image.click();
  const lightbox = page.getByTestId("chat-image-lightbox"); await expect(lightbox).toBeVisible();
  expect(await lightbox.evaluate(node => node.contains(document.activeElement))).toBe(true);
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  await page.keyboard.press("Tab"); expect(await lightbox.evaluate(node => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Shift+Tab"); expect(await lightbox.evaluate(node => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape"); await expect(lightbox).toHaveCount(0); await expect(panel(page)).toBeVisible(); await expect(image).toBeFocused();
  await page.keyboard.press("Escape"); await expect(panel(page)).toHaveCount(0);
});

test("MSG14 post context remains a real details link, not an invented nested dialog", async ({ page }) => {
  await ready(page); await open(page); const link = panel(page).locator('a[href="/posts/context-old-thread"]').first();
  await expect(link).toHaveAttribute("href", "/posts/context-old-thread");
  // Next navigation closes the panel through the existing pathname ownership rule.
  await page.evaluate("updateUi({path:'/posts/context-old-thread'})"); await expect(panel(page)).toHaveCount(0);
});

test("MSG14 hiding the actual portal revokes reading until it is displayed again", async ({ page }) => {
  await ready(page); await open(page);
  await expect.poll(() => page.evaluate("view().conversationId")).toBe("old-thread");
  await panel(page).evaluate(node => node.setAttribute("hidden", ""));
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  const reads = await page.evaluate("reads.length");
  await page.evaluate("deliver({conversationId:'old-thread',message:{id:'hidden-portal-message',senderUserId:'provider',content:'Hidden delivery',sentAt:'2026-11-29T10:00:00Z'}})");
  expect(await page.evaluate("reads.length")).toBe(reads);
  await panel(page).evaluate(node => node.removeAttribute("hidden"));
  await expect.poll(() => page.evaluate("view().conversationId")).toBe("old-thread");
});

test("MSG14 new body portals stay inert and pre-existing inert state is restored", async ({ page }) => {
  await ready(page); await page.evaluate("const a=document.createElement('aside');a.id='prior-inert';a.inert=true;document.body.append(a)");
  await open(page); await page.evaluate("const b=document.createElement('button');b.id='late-portal';document.body.append(b)");
  await expect(page.locator("#late-portal")).toHaveAttribute("inert", "");
  await page.keyboard.press("Escape"); await expect(page.locator("#prior-inert")).toHaveAttribute("inert", ""); await expect(page.locator("#late-portal")).not.toHaveAttribute("inert", "");
});

test.describe("MSG14 real production keyboard behavior", () => {
  test.skip(!process.env.WESAL_ACCESSIBILITY_PRODUCTION, "Requires an isolated frontend production server with mocked APIs.");
  for (const lang of ["ar", "en"]) for (const width of [390, 768, 1366]) test(`${lang} ${width}px: open, trap, Escape and restore`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); const trigger = await mountProductionMessaging(page, lang);
    await trigger.focus(); await page.keyboard.press("Enter"); await expect(page.getByTestId("messages-inbox-close")).toBeFocused();
    await panel(page).locator("textarea").fill("Production draft");
    await page.getByTestId("messages-inbox-resize").focus(); await page.keyboard.press("Shift+Tab");
    await expect(panel(page).locator('button[type="submit"]')).toBeFocused();
    await page.keyboard.press("Tab"); await expect(page.getByTestId("messages-inbox-resize")).toBeFocused();
    await page.keyboard.press("Escape"); await expect(panel(page)).toHaveCount(0);
    if (width >= 1024) await expect(trigger).toBeFocused();
    else expect(await page.evaluate("document.activeElement.isConnected && !document.activeElement.closest('[inert],[hidden]')")).toBe(true);
    await expect(page.locator("textarea").first()).toHaveValue("Production draft");
  });
});
