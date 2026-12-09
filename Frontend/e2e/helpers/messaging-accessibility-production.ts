import { expect, type Page } from "@playwright/test";
import ar from "../../src/i18n/messages/ar";
import en from "../../src/i18n/messages/en";

export const accessibilityConversationId = "22222222-3333-4444-5555-666666666666";
export async function mountProductionMessaging(page: Page, lang: string) {
  await page.addInitScript(lang => {
    const role = "RegisteredUser", id = "accessibility-user";
    const token = "test." + btoa(JSON.stringify({ sub: id, role, exp: Date.now() / 1000 + 3600 })) + ".test";
    sessionStorage.setItem("wesal-access-token", token);
    sessionStorage.setItem("wesal_auth", JSON.stringify({ token, user: { id, role, name: "Account" } }));
    localStorage.setItem("wesal_ui_lang", lang);
  }, lang);
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data), headers: { "access-control-allow-origin": "*" } });
    if (url.pathname.startsWith("/hubs/")) return json({}, 404);
    if (!url.pathname.startsWith("/api/v1/")) return ["localhost", "127.0.0.1"].includes(url.hostname) ? route.continue() : route.abort();
    if (route.request().method() === "OPTIONS") return json({});
    const path = url.pathname.slice(7);
    if (path === "/session") return json({ isAuthenticated: true, role: "RegisteredUser", userName: "Account" });
    if (path === "/language") return json({ language: lang });
    if (path === "/profile") return json({ id: "accessibility-user", fullName: "Account", role: "RegisteredUser", isSetupComplete: true, approvalStatus: "Approved" });
    if (path.endsWith("/unread-count")) return json({ unreadCount: 0 });
    if (path === "/notifications") return json({ items: [], pageNumber: 1, pageSize: 40, totalCount: 0, totalPages: 0 });
    if (path === "/conversations") return json({ items: [{ conversationId: accessibilityConversationId, kind: "CustomerProvider", hallId: "", hallName: "", otherParticipantId: "provider", otherParticipantName: "Provider", createdAt: "2026-11-27T10:00:00Z", unreadMessageCount: 0 }], pageNumber: 1, pageSize: 100, totalCount: 1, totalPages: 1 });
    if (path === `/conversations/${accessibilityConversationId}/messages`) return json({ conversationId: accessibilityConversationId, hallId: "", hallName: "", messages: [] });
    if (path.startsWith("/profile/")) return json({ userId: "provider", role: "EventCoordinator", approvalStatus: "Approved", displayName: "Provider", isPubliclyAvailable: true, posts: [], offers: [] });
    if (path.endsWith("/read")) return route.fulfill({ status: 204 });
    if (path === "/halls/my" || path.includes("/halls/owned")) return json([]);
    return json({});
  });
  await page.goto(`/messages/${accessibilityConversationId}?attach=1`);
  await expect(page.locator("textarea").first()).toBeEnabled();
  return productionMessagesTrigger(page, lang);
}

export async function productionMessagesTrigger(page: Page, lang: string) {
  if ((page.viewportSize()?.width ?? 1366) < 1024) {
    await page.getByRole("button", { name: (lang === "ar" ? ar : en)["nav.menu"], exact: true }).click();
  }
  await expect(page.locator('[data-testid="navbar-messages-trigger"]:visible').first()).toBeVisible();
  return page.locator('[data-testid="navbar-messages-trigger"]:visible').first();
}
