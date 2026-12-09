import { expect, test } from "@playwright/test";
import { buildNavigationHarness, mountNavigationHarness } from "./helpers/message-notification-navigation-harness";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";

test.beforeAll(buildNavigationHarness);
test("T01/T05 Admin popup opens the exact conversation outside the loaded inbox", async ({ page }) => {
  const errors = await mountNavigationHarness(page);
  await page.evaluate("incoming('outside')");
  await page.getByTestId("message-notification-banner").getByRole("button").first().click();
  await expect(page).toHaveURL(/\/admin\/messages\?conversation_id=outside$/);
  await expect(page.getByTestId("admin-messages-page")).toContainText("account-A-token history outside");
  expect(await page.evaluate("threads.every(r=>r.id==='outside')")).toBe(true);
  expect(await page.evaluate("inbox.isOpen")).toBe(false); expect(errors).toEqual([]);
});

test("T03/T04 two admin notifications select their own conversation on the existing page", async ({ page }) => {
  await mountNavigationHarness(page); await page.evaluate("navigate('/admin/messages')");
  await page.getByTestId("admin-message-item").filter({ hasText: "Peer A" }).click();
  await expect(page.getByTestId("admin-message-thread")).toContainText("history A");
  await page.evaluate("incoming('B')"); await page.getByTestId("message-notification-banner").getByRole("button").first().click();
  await expect(page).toHaveURL(/conversation_id=B$/); await expect(page.getByTestId("admin-message-thread")).toContainText("history B");
  await page.evaluate("incoming('A')"); await page.getByTestId("message-notification-banner").getByRole("button").first().click();
  await expect(page).toHaveURL(/conversation_id=A$/); await expect(page.getByTestId("admin-message-thread")).toContainText("history A");
});

for (const [role, base] of [["RegisteredUser", "/profile/messages"], ["HallOwner", "/owner/messages"], ["EventCoordinator", "/profile/messages"], ["Photographer", "/profile/messages"]]) {
  test(`T06–T09 ${role}: existing popup behavior and exact role destination remain`, async ({ page }) => {
    await mountNavigationHarness(page, `role=${role}`); await page.evaluate("incoming('B')");
    await page.getByTestId("message-notification-banner").getByRole("button").first().click();
    await expect(page).toHaveURL(new RegExp(base + "\\?conversation_id=B$"));
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("B");
    await expect.poll(() => page.evaluate("threads.some(r=>r.id==='B')")).toBe(true);
  });
}

for (const role of ["EventCoordinator", "Photographer"]) {
  test(`T10/T11 ${role}: trusted administration thread preserves contact=admin`, async ({ page }) => {
    await mountNavigationHarness(page, `role=${role}`);
    await page.evaluate("adminThread='admin-thread';inbox.refreshInbox()");
    await expect.poll(() => page.evaluate("inbox.conversations.some(c=>c.conversationId==='admin-thread')")).toBe(true);
    await page.evaluate("incoming('admin-thread')"); await page.getByTestId("message-notification-banner").getByRole("button").first().click();
    await expect(page).toHaveURL(/\/profile\/messages\?contact=admin&conversation_id=admin-thread$/);
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("admin-thread");
  });
}

for (const [lang, catalog] of [["ar", ar], ["en", en]] as const) {
  for (const [status, key] of [[401, "errors.conversation.unauthorized"], [403, "errors.conversation.accessDenied"], [404, "errors.conversation.missing"], [500, "errors.thread.load"]] as const) {
    test(`T13/T14/T22 ${lang}: HTTP ${status} shows an actionable conversation error`, async ({ page }) => {
      await mountNavigationHarness(page, `lang=${lang}`); await page.evaluate(status => {
        const w = window as unknown as { failThreads: number; incoming: (id: string) => void }; w.failThreads = status; w.incoming("unavailable");
      }, status);
      await page.getByTestId("message-notification-banner").getByRole("button").first().click();
      await expect(page.getByTestId("thread-error")).toContainText(catalog[key]);
      await expect(page.getByTestId("thread-error")).not.toContainText("PRIVATE");
      expect(await page.evaluate("posts.filter(r=>r.p.endsWith('/read')).length")).toBe(0);
      await page.evaluate("failThreads=0"); await page.getByTestId("thread-error").getByRole("button").click();
      await expect(page.getByTestId("admin-message-thread")).toContainText("history unavailable");
    });
  }
}

for (const transition of ["login('account-B')", "logout()", "logout();login('account-A')"]) {
  test(`T15/T17 stale popup action is invalid after ${transition}`, async ({ page }) => {
    await mountNavigationHarness(page); await page.evaluate("incoming('private')");
    await expect(page.getByTestId("message-notification-banner")).toBeVisible();
    await page.evaluate("window.savedAction=bannerAction");
    await page.evaluate(transition); await page.evaluate("savedAction()");
    expect(await page.evaluate("navigations")).toEqual([]); expect(await page.evaluate("threads.length")).toBe(0);
  });
  test(`T15/T17 stale persistent notification action is invalid after ${transition}`, async ({ page }) => {
    await mountNavigationHarness(page); await page.evaluate("pushMessage('private')");
    await expect.poll(() => page.evaluate("notifications.items.length")).toBe(1);
    await page.evaluate("window.savedOpen=notifications.openNotification;window.savedItem=notifications.items[0]");
    await page.evaluate(transition); await page.evaluate("savedOpen(savedItem)");
    expect(await page.evaluate("navigations")).toEqual([]);
  });
}

test("T16/T19 delayed admin retrieval is session-owned and does not read before displaying", async ({ page }) => {
  await mountNavigationHarness(page); await page.evaluate("holdThreads=true;incoming('old')");
  await page.getByTestId("message-notification-banner").getByRole("button").first().click();
  await expect.poll(() => page.evaluate("threads.some(r=>r.id==='old')")).toBe(true);
  expect(await page.evaluate("posts.length")).toBe(0);
  await page.evaluate("navigate('/admin/messages?conversation_id=new');login('account-B');holdThreads=false");
  await expect.poll(() => page.evaluate("threads.some(r=>r.id==='new'&&r.token==='account-B-token')")).toBe(true);
  await page.evaluate("threads.filter(r=>r.id==='old').forEach(r=>r.resolve());threads.filter(r=>r.id==='new'&&r.token==='account-B-token').forEach(r=>r.resolve())");
  await expect(page.getByTestId("admin-message-thread")).toContainText("account-B-token history new");
  await expect(page.getByTestId("admin-message-thread")).not.toContainText("history old");
  expect(await page.evaluate("posts.some(r=>r.p.includes('/old/read'))")).toBe(false);
});

test("T12 missing notification identifiers open the localized admin list without selecting a fallback", async ({ page }) => {
  await mountNavigationHarness(page); await page.evaluate("pushMessage('')");
  await expect.poll(() => page.evaluate("notifications.items.length")).toBe(1);
  await page.evaluate("notifications.openNotification(notifications.items[0])");
  await expect(page).toHaveURL(/\/admin\/messages$/);
  await expect(page.getByTestId("admin-messages-placeholder")).toContainText(en["admin.messages.pickConversation"]);
  expect(await page.evaluate("threads.length")).toBe(0);
});

test("T25/T26 duplicate messages and independent notification identities retain their protections", async ({ page }) => {
  await mountNavigationHarness(page); await page.evaluate("incoming('A');incoming('A')");
  await expect(page.getByTestId("message-notification-banner")).toBeVisible();
  await expect(page.getByTestId("message-notification-banner")).not.toContainText("2");
  await page.evaluate("pushMessage('A');pushMessage('B')");
  await expect.poll(() => page.evaluate("notifications.items.length")).toBe(2);
  expect(await page.evaluate("new Set(notifications.items.map(i=>i.id)).size")).toBe(2);
  await page.evaluate("notifications.openNotification(notifications.items.find(i=>i.metadata.conversation_id==='B'))");
  await expect(page).toHaveURL(/conversation_id=B$/);
});

test("T18 repeated popup and persistent clicks do not duplicate navigation", async ({ page }) => {
  await mountNavigationHarness(page); await page.evaluate("incoming('A')");
  await expect(page.getByTestId("message-notification-banner")).toBeVisible();
  await page.evaluate("const open=bannerAction;open();open();open()");
  await expect.poll(() => page.evaluate("navigations.length")).toBe(1);
  await page.evaluate("pushMessage('B')"); await expect.poll(() => page.evaluate("notifications.items.length")).toBe(1);
  await page.evaluate("const open=notifications.openNotification,item=notifications.items[0];open(item);open(item);open(item)");
  await expect.poll(() => page.evaluate("navigations.length")).toBe(2);
  await expect(page).toHaveURL(/conversation_id=B$/);
});

test("T20 parked floating draft is preserved when an admin notification opens another thread", async ({ page }) => {
  await mountNavigationHarness(page); await page.evaluate("inbox.openInbox('A')");
  await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("A");
  await page.evaluate("inbox.setDraft('Keep my draft');inbox.closeInbox()");
  await expect.poll(() => page.evaluate("inbox.isOpen")).toBe(false);
  await page.evaluate("incoming('B')");
  await page.getByTestId("message-notification-banner").getByRole("button").first().click();
  await expect(page).toHaveURL(/conversation_id=B$/);
  expect(await page.evaluate("inbox.draft")).toBe("Keep my draft"); expect(await page.evaluate("inbox.isOpen")).toBe(false);
});

test("T24 browser back/forward preserves exact admin conversation and allows reopening a read notification", async ({ page }) => {
  await mountNavigationHarness(page); await page.evaluate("pushMessage('A')");
  await expect.poll(() => page.evaluate("notifications.items.length")).toBe(1);
  await page.evaluate("notifications.openNotification(notifications.items[0])"); await expect(page).toHaveURL(/conversation_id=A$/);
  await page.goBack(); await expect(page).toHaveURL(/\/msg12-test/);
  await page.evaluate("notifications.openNotification(notifications.items[0])"); await expect(page).toHaveURL(/conversation_id=A$/);
  await page.evaluate("pushMessage('B')"); await expect.poll(() => page.evaluate("notifications.items.length")).toBe(2);
  await page.evaluate("notifications.openNotification(notifications.items.find(x=>x.metadata.conversation_id==='B'))"); await expect(page).toHaveURL(/conversation_id=B$/);
  await page.goBack(); await expect(page).toHaveURL(/conversation_id=A$/); await expect(page.getByTestId("admin-message-thread")).toContainText("history A");
  await page.goForward(); await expect(page).toHaveURL(/conversation_id=B$/); await expect(page.getByTestId("admin-message-thread")).toContainText("history B");
});

for (const lang of ["ar", "en"]) for (const width of [390, 768, 1366]) {
  test(`T21/T22 ${lang} at ${width}px: admin navbar notification selects the exact target`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await mountNavigationHarness(page, `lang=${lang}`); await page.evaluate("pushMessage('B')");
    await page.locator("#dropdown").click(); await page.getByTestId("account-notifications-panel").getByText("Message B", { exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/messages\?conversation_id=B$/);
    await expect(page.getByTestId("admin-message-thread")).toContainText("history B");
    await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  });
}

test("T02 Admin generic REST message notification is visible and opens its actual thread", async ({ page }) => {
  await mountNavigationHarness(page);
  await page.evaluate("notificationRows=[{id:'11111111-1111-1111-1111-111111111111',type:'NewMessage',title:'Message from REST',body:'Body',conversationId:'B',createdAt:'2030-01-01T00:00:00Z',isRead:false}];void refreshNotifications()");
  await expect(page.getByTestId("platform-notifications-feed")).toContainText("Message from REST");
  await page.getByTestId("platform-notification-11111111-1111-1111-1111-111111111111").click();
  await expect(page).toHaveURL(/\/admin\/messages\?conversation_id=B$/);
  await expect(page.getByTestId("admin-messages-page")).toContainText("history B");
});
