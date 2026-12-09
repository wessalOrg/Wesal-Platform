import { expect, test, type Page } from "@playwright/test";

const conversationId = "33333333-3333-3333-3333-333333333333";
const notificationId = "44444444-4444-4444-4444-444444444444";
async function setup(page: Page, lang = "en", role = "Admin", failure = 0) {
  const reads: string[] = [], requests: string[] = [];
  await page.addInitScript(({ lang, role }) => {
    const user = "msg12-" + role;
    const token = "test." + btoa(JSON.stringify({ sub: user, role, exp: Date.now() / 1000 + 3600 })) + ".test";
    sessionStorage.setItem("wesal-access-token", token);
    sessionStorage.setItem("wesal_auth", JSON.stringify({ token, user: { id: user, name: user, role } }));
    localStorage.setItem("wesal_ui_lang", lang);
  }, { lang, role });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
    if (url.pathname.startsWith("/hubs/")) return json({}, 404);
    if (!url.pathname.startsWith("/api/v1/")) return ["localhost", "127.0.0.1"].includes(url.hostname) ? route.continue() : route.abort();
    if (route.request().method() === "OPTIONS") return json({});
    const p = url.pathname.slice(7); requests.push(p);
    if (p === "/session") return json({ isAuthenticated: true, role, userName: "Admin" });
    if (p === "/language") return json({ language: lang });
    if (p === "/profile") return json({ id: "msg12-" + role, fullName: "Account", role, isSetupComplete: true, approvalStatus: "Approved" });
    if (p === "/notifications") return json({ items: [{ id: notificationId, type: "NewMessage", title: "Exact production message", body: "Open intended conversation", conversationId,
      actionTarget: "Conversation", targetId: conversationId, createdAt: "2026-11-28T10:00:00Z", isRead: false }], pageNumber: 1, pageSize: 40, totalCount: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false });
    if (p.endsWith("/unread-count")) return json({ unreadCount: p.startsWith("/notifications") ? 1 : 0 });
    if (p === "/admin/subscriptions") return json([]);
    if (p === "/conversations") return json({ items: [], pageNumber: 1, pageSize: 100, totalCount: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false });
    if (p === `/conversations/${conversationId}/messages`) { reads.push(conversationId); return failure ? json({ title: "PRIVATE error" }, failure) : json({ conversationId, hallId: "", hallName: "", messages: [{ id: "production-history", senderUserId: "peer", senderName: "Professional", content: "Exact production conversation history", sentAt: "2026-11-28T10:00:00Z" }] }); }
    if (p.endsWith("/read") || p.endsWith("/read-all")) return route.fulfill({ status: 204 });
    if (p === "/halls/my" || p.includes("/halls/owned")) return json([]);
    return json({});
  });
  return { reads, requests };
}

for (const lang of ["ar", "en"]) for (const width of [390, 1366]) {
  test(`T02/T21/T22/T24 real App Router ${lang} ${width}px opens the notification's exact admin conversation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); const { reads } = await setup(page, lang);
    await page.goto("/admin/messages"); await expect(page.getByTestId("admin-messages-page")).toBeVisible();
    await page.getByTestId("navbar-notifications-trigger").click();
    await page.getByTestId(`platform-notification-${notificationId}`).click();
    await expect(page).toHaveURL(new RegExp(`/admin/messages\\?conversation_id=${conversationId}$`));
    await expect(page.getByTestId("admin-message-thread")).toContainText("Exact production conversation history");
    expect(new Set(reads)).toEqual(new Set([conversationId]));
    await page.reload(); await expect(page.getByTestId("admin-message-thread")).toContainText("Exact production conversation history");
    await page.goBack(); await expect(page).toHaveURL(/\/admin\/messages$/);
    await page.goForward(); await expect(page).toHaveURL(new RegExp(`conversation_id=${conversationId}$`));
    await expect(page.getByTestId("admin-message-thread")).toContainText("Exact production conversation history");
  });
}

for (const role of ["RegisteredUser", "HallOwner", "Photographer"]) {
  test(`${role}: notification destinations cannot bypass the existing admin route guard`, async ({ page }) => {
    const { reads, requests } = await setup(page, "en", role);
    await page.goto(`/admin/messages?conversation_id=${conversationId}`);
    await expect(page).not.toHaveURL(/\/admin\//);
    await expect(page.getByTestId("admin-messages-page")).toHaveCount(0);
    expect(reads).toEqual([]); expect(requests).not.toContain("/admin/subscriptions");
  });
}

test("T13/T14 real admin deep link keeps the requested ID and shows a localized forbidden state", async ({ page }) => {
  const { reads } = await setup(page, "en", "Admin", 403);
  await page.goto(`/admin/messages?conversation_id=${conversationId}`);
  await expect(page.getByTestId("thread-error")).toBeVisible();
  await expect(page.getByTestId("thread-error")).not.toContainText("PRIVATE");
  expect(new Set(reads)).toEqual(new Set([conversationId]));
});
