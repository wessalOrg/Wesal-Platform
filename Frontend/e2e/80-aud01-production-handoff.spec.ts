import { expect, test } from "@playwright/test";
import { accessibilityConversationId, mountProductionMessaging, productionMessagesTrigger } from "./helpers/messaging-accessibility-production";

test.skip(!process.env.WESAL_ACCESSIBILITY_PRODUCTION, "Requires an isolated production frontend with mocked APIs.");
const offerId = "11111111-1111-1111-1111-111111111111";
const otherConversation = "33333333-3333-4444-5555-666666666666";
for (const lang of ["ar", "en"]) for (const width of [390, 1366]) for (const reuse of [true, false]) {
  test(`production ${lang} ${width}px: offer handoff reuse=${reuse}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await mountProductionMessaging(page, lang);
    const target = reuse ? accessibilityConversationId : otherConversation;
    await page.route("**/api/v1/conversations/*/messages", route => {
      const id = new URL(route.request().url()).pathname.split("/").at(-2);
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ conversationId: id, hallId: "", hallName: "", messages: [
        { id: "history-" + id, senderUserId: "provider", senderName: "Provider", content: "History " + id, sentAt: "2026-11-27T10:00:00Z", contextOfferId: offerId, contextTitle: "Offer", contextItemAvailable: true },
      ] }) });
    });
    await page.route("**/api/v1/offers/**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify(route.request().method() === "POST"
      ? { conversationId: target, isExisting: true }
      : { id: offerId, ownerUserId: "provider", content: "Production offer", oldPrice: 200, offerPrice: 100, startsAt: "2020-01-01T00:00:00Z", endsAt: "2099-01-01T00:00:00Z", images: [] }) }));
    await page.reload(); await expect(page.locator("textarea").first()).toBeEnabled();
    await page.locator("textarea").first().fill("Production shared draft");
    await (await productionMessagesTrigger(page, lang)).click();
    const panel = page.getByTestId("messages-inbox-overlay"); await expect(panel.locator("textarea")).toHaveValue("Production shared draft");
    await panel.locator(`a[href*="${offerId}"]`).first().click();
    const modal = page.getByTestId("professional-offer-details"); await expect(modal).toBeVisible();
    await modal.getByTestId("offer-inquiry-button").click(); await expect(modal).toHaveCount(0);
    await expect(panel.getByTestId("thread-message").filter({ hasText: "History " + target })).toBeVisible();
    await expect(panel.locator("textarea")).toBeEnabled();
    await expect(panel.locator("textarea")).toHaveValue(reuse ? "Production shared draft" : "");
    expect(await panel.evaluate(node => node.contains(document.activeElement))).toBe(true);
  });
}
