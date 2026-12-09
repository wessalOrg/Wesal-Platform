import { test, expect, type Page } from "@playwright/test";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";
import { buildNotificationRecoveryHarness, mount, hydrateAfterReload, feed, more, id } from "./helpers/notification-recovery-harness";

test.beforeAll(buildNotificationRecoveryHarness);
async function ready(page: Page, lang = "en") { await mount(page, { lang }); await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85); }
async function read(page: Page, n = 1) { await page.evaluate(n => { const w = window as unknown as { currentNotifications: { markRead: (id: string) => void }; id: (n: number) => string }; w.currentNotifications.markRead(w.id(n)); }, n); }
async function held(page: Page) { await page.evaluate("window.holdWrite=true"); await read(page); await expect.poll(() => page.evaluate("writes.length")).toBe(1); }
const row = (page: Page, n = 1) => page.getByTestId("platform-notification-" + id(n));

test("MSG13 failed read restores notification and unread count", async ({ page }) => {
  await ready(page); await page.evaluate("window.failWrite=500"); await read(page);
  await expect(row(page)).toHaveAttribute("data-read", "false");
  await expect(page.getByTestId("notifications-read-error")).toBeVisible();
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85);
});
for (const lang of ["ar", "en"] as const) for (const status of [0, 403, 500]) test(`MSG13 ${lang}: ${status || 'network'} rollback and explicit retry`, async ({ page }) => {
  await ready(page, lang); await held(page);
  await expect(row(page)).toHaveAttribute("data-read", "true");
  await page.evaluate(status => (window as unknown as { writes: Array<{ reject: (status: number) => void }> }).writes[0].reject(status), status);
  await expect(row(page)).toHaveAttribute("data-read", "false");
  const error = page.getByTestId("notifications-read-error");
  await expect(error).toContainText((lang === "ar" ? ar : en)[status === 403 ? "notifications.read.forbidden" : "notifications.read.failed"]);
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85);
  expect(await page.evaluate("notificationStore.listPlatformNotifications().find(x=>x.id===id(1)).is_read")).toBe(false);
  await page.evaluate("window.holdWrite=false");
  await error.getByRole("button", { name: (lang === "ar" ? ar : en)["common.retry"], exact: true }).click();
  await expect(row(page)).toHaveAttribute("data-read", "true");
  await expect(error).toHaveCount(0);
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(84);
  expect(await page.evaluate("writes.map(x=>x.path)")).toEqual([`/notifications/${id(1)}/read`, `/notifications/${id(1)}/read`]);
});
test("MSG13 successful read persists and survives remount", async ({ page }) => {
  await ready(page); await read(page); await expect(row(page)).toHaveAttribute("data-read", "true");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(84);
  await page.evaluate("toggle()"); await expect(feed(page)).toHaveCount(0);
  await page.evaluate("toggle()"); await expect(row(page)).toHaveAttribute("data-read", "true");
  expect(await page.evaluate("notificationStore.listPlatformNotifications().find(x=>x.id===id(1)).is_read")).toBe(true);
});
test("MSG13 failed read does not persist after remount", async ({ page }) => {
  await ready(page); await page.evaluate("window.failWrite=500"); await read(page);
  await expect(page.getByTestId("notifications-read-error")).toBeVisible();
  await page.evaluate("toggle()"); await expect(feed(page)).toHaveCount(0); await page.evaluate("toggle()");
  await expect(row(page)).toHaveAttribute("data-read", "false");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85);
});
test("MSG13 independent concurrent reads reconcile success and failure", async ({ page }) => {
  await ready(page); await page.evaluate("window.holdWrite=true;currentNotifications.markRead(id(1));currentNotifications.markRead(id(2))");
  await expect.poll(() => page.evaluate("writes.length")).toBe(2);
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(83);
  await page.evaluate("writes[1].resolve();writes[0].reject()");
  await expect(row(page, 1)).toHaveAttribute("data-read", "false"); await expect(row(page, 2)).toHaveAttribute("data-read", "true");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(84);
});
test("MSG13 repeated pending reads coalesce the exact notification request", async ({ page }) => {
  await ready(page); await page.evaluate("window.holdWrite=true;void entry().markRead(id(1));void entry().markRead(id(1));currentNotifications.markRead(id(1))");
  await expect.poll(() => page.evaluate("writes.length")).toBe(1); await page.evaluate("writes[0].resolve()");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(84);
});
test("MSG13 older individual failure cannot undo successful mark-all", async ({ page }) => {
  await ready(page); await held(page); await page.evaluate("currentNotifications.markAllRead()");
  await expect.poll(() => page.evaluate("writes.length")).toBe(2); await page.evaluate("writes[1].resolve()");
  await expect.poll(() => page.evaluate("rows.every(x=>x.isRead)")).toBe(true);
  await page.evaluate("writes[0].reject()");
  await expect(row(page)).toHaveAttribute("data-read", "true"); await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(0);
  await expect(page.getByTestId("notifications-read-error")).toHaveCount(0);
});
test("MSG13 failed mark-all preserves a newer successful individual read", async ({ page }) => {
  await ready(page); await page.evaluate("window.holdWrite=true;currentNotifications.markAllRead();void entry().markRead(id(1))");
  await expect.poll(() => page.evaluate("writes.length")).toBe(2); await page.evaluate("writes[1].resolve();writes[0].reject()");
  await expect(row(page)).toHaveAttribute("data-read", "true"); await expect(row(page, 2)).toHaveAttribute("data-read", "false");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(84);
});
test("MSG13 failed mark-all restores local notifications without persisting optimism", async ({ page }) => {
  await ready(page); await page.evaluate("actions.incoming()");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(86);
  await page.evaluate("window.holdWrite=true;currentNotifications.markAllRead()");
  await expect.poll(() => page.evaluate("currentNotifications.items.every(x=>x.is_read)")).toBe(true);
  await page.evaluate("writes[0].reject()");
  await expect.poll(() => page.evaluate("currentNotifications.items.filter(x=>x.id.startsWith('notify-')).every(x=>!x.is_read)")).toBe(true);
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(86);
});
test("MSG13 pending REST cannot persist a failed optimistic overlay", async ({ page }) => {
  await ready(page); await page.evaluate("window.deferred=true;void entry().refreshList(true)");
  await expect.poll(() => page.evaluate("requests.filter(x=>x.path==='/notifications').length")).toBe(2);
  await held(page); await page.evaluate("requests.filter(x=>x.path==='/notifications').at(-1).resolve()");
  await expect(row(page)).toHaveAttribute("data-read", "true"); await page.evaluate("writes[0].reject()");
  await expect(row(page)).toHaveAttribute("data-read", "false");
  expect(await page.evaluate("notificationStore.listPlatformNotifications().find(x=>x.id===id(1)).is_read")).toBe(false);
});
test("MSG13 older REST response cannot undo a successful read", async ({ page }) => {
  await ready(page); await page.evaluate("window.deferred=true;void entry().refreshList(true)");
  await expect.poll(() => page.evaluate("requests.filter(x=>x.path==='/notifications').length")).toBe(2);
  await read(page); await expect.poll(() => page.evaluate("rows[0].isRead")).toBe(true);
  await page.evaluate("requests.filter(x=>x.path==='/notifications').at(-1).resolve()");
  await expect(row(page)).toHaveAttribute("data-read", "true");
});
test("MSG13 page-two read failure retains pagination and unread state", async ({ page }) => {
  await ready(page); await more(page).click(); await expect(feed(page).locator("li")).toHaveCount(80);
  await page.evaluate("window.failWrite=500;currentNotifications.markRead(id(60))");
  await expect(page.getByTestId("notifications-read-error")).toBeVisible(); await expect(row(page, 60)).toHaveAttribute("data-read", "false");
  await expect(feed(page).locator("li")).toHaveCount(80); await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85);
});
for (const transition of ["actions.logout()", "actions.login('B')", "actions.logout();actions.login('A')", "actions.refreshSession()", "toggle()"])
  test(`MSG13 pending failure is harmless after ${transition}`, async ({ page }) => {
    await ready(page); await held(page); await page.evaluate(transition); await page.evaluate("writes[0].reject()");
    await expect(page.getByTestId("notifications-read-error")).toHaveCount(0);
    if (transition !== "toggle()" && transition !== "actions.logout()") {
      await expect(row(page)).toHaveAttribute("data-read", "false"); await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85);
    }
  });
test("MSG13 retained old read callback cannot dispatch under new credentials", async ({ page }) => {
  await ready(page); await page.evaluate("window.oldRead=currentNotifications.markRead;actions.login('B');oldRead(id(1))");
  await expect.poll(() => page.evaluate("currentNotifications.account?.userId")).toBe("B");
  expect(await page.evaluate("writes.length")).toBe(0);
});
test("MSG13 authentication rejection restores state without generic error or automatic POST retry", async ({ page }) => {
  await ready(page); await page.evaluate("window.failWrite=401"); await read(page);
  await expect.poll(() => page.evaluate("writes.length")).toBe(1); await expect(row(page)).toHaveAttribute("data-read", "false");
  await expect(page.getByTestId("notifications-read-error")).toHaveCount(0);
});

for (const success of [true, false]) test(`MSG13 full document reload preserves ${success ? 'successful' : 'failed'} read state`, async ({ page }) => {
  await ready(page); if (!success) await page.evaluate("window.failWrite=500"); await read(page);
  if (success) await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(84);
  else await expect(page.getByTestId("notifications-read-error")).toBeVisible();
  await page.reload(); await hydrateAfterReload(page);
  await expect(row(page)).toHaveAttribute("data-read", success ? "true" : "false");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(success ? 84 : 85);
});

for (const transition of ["actions.logout()", "actions.login('B')", "actions.logout();actions.login('A')", "actions.refreshSession()", "toggle()"])
  test(`MSG13 late successful write cannot mutate state after ${transition}`, async ({ page }) => {
    await ready(page); await held(page);
    await page.evaluate("window.rows=Array.from({length:85},(_,i)=>make(i+1))");
    await page.evaluate(transition);
    if (transition !== "toggle()" && transition !== "actions.logout()") await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85);
    await page.evaluate("writes[0].resolve()");
    await expect(page.getByTestId("notifications-read-error")).toHaveCount(0);
    if (transition !== "toggle()" && transition !== "actions.logout()") {
      await expect(row(page)).toHaveAttribute("data-read", "false"); await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(85);
    }
  });
for (const all of [true, false]) test(`MSG13 same-turn account change cancels queued ${all ? 'all' : 'individual'} dispatch`, async ({ page }) => {
  await ready(page);
  await page.evaluate(all => {
    const w = window as unknown as { currentNotifications: { markRead: (id: string) => void; markAllRead: () => void }; id: (n: number) => string; actions: { login: (id: string) => void } };
    if (all) w.currentNotifications.markAllRead(); else w.currentNotifications.markRead(w.id(1));
    w.actions.login("B");
  }, all);
  await expect.poll(() => page.evaluate("currentNotifications.account?.userId")).toBe("B");
  expect(await page.evaluate("writes.length")).toBe(0);
});

test("MSG13 read error does not restart an older notification toast lifetime", async ({ page }) => {
  await ready(page); await page.clock.install(); await page.evaluate("actions.incoming()");
  await expect(page.getByTestId("platform-notification-toast")).toBeVisible();
  await page.evaluate("window.failWrite=500;currentNotifications.markRead(id(1))");
  const error = page.getByTestId("notifications-read-error"); await expect(error).toBeVisible();
  await page.clock.fastForward(6201);
  await error.getByRole("button", { name: en["common.close"], exact: true }).click();
  await expect(page.getByTestId("platform-notification-toast")).toHaveCount(0);
});

test("MSG13 successful mark-all clears only previously failed reads", async ({ page }) => {
  await ready(page); await page.evaluate("window.failWrite=500;currentNotifications.markRead(id(1))");
  await expect(page.getByTestId("notifications-read-error")).toBeVisible();
  await page.evaluate("window.failWrite=false;currentNotifications.markAllRead()");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(0);
  await expect(page.getByTestId("notifications-read-error")).toHaveCount(0);
});

test("MSG13 notifications arriving after bulk server processing remain unread", async ({ page }) => {
  await ready(page); await page.evaluate("window.holdWrite=true;currentNotifications.markAllRead()");
  await expect.poll(() => page.evaluate("writes.length")).toBe(1);
  await page.evaluate("writes[0].apply();actions.incoming();writes[0].resolve()");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(1);
  expect(await page.evaluate("currentNotifications.items.filter(x=>x.id.startsWith('notify-')).every(x=>!x.is_read)")).toBe(true);
  expect(await page.evaluate("notificationStore.listPlatformNotifications().filter(x=>x.id.startsWith('notify-')).every(x=>!x.is_read)")).toBe(true);
});
test("MSG13 a page fetched during bulk write is reconciled without resetting pagination", async ({ page }) => {
  await ready(page); await page.evaluate("window.holdWrite=true;currentNotifications.markAllRead();window.deferred=true;currentNotifications.loadMore()");
  await expect.poll(() => page.evaluate("requests.filter(x=>x.params?.page===2).length")).toBe(1);
  await page.evaluate("writes[0].resolve();requests.filter(x=>x.params?.page===2)[0].resolve()");
  await expect.poll(() => page.evaluate("requests.filter(x=>x.params?.page===2).length")).toBe(2);
  await page.evaluate("window.deferred=false;requests.filter(x=>x.params?.page===2).at(-1).resolve()");
  await expect(feed(page).locator("li")).toHaveCount(80);
  await expect.poll(() => page.evaluate("currentNotifications.items.every(x=>x.is_read)")).toBe(true);
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(0);
});

test("MSG13 retained retry cannot target a different later failure", async ({ page }) => {
  await ready(page); await page.evaluate("window.failWrite=500;currentNotifications.markRead(id(1))");
  const error = page.getByTestId("notifications-read-error"); await expect(error).toBeVisible();
  await page.evaluate("window.oldRetry=currentNotifications.retryRead;window.failWrite=false;void entry().markRead(id(1))");
  await expect(row(page)).toHaveAttribute("data-read", "true");
  await page.evaluate("window.failWrite=500;currentNotifications.markRead(id(2))"); await expect(error).toBeVisible();
  await page.evaluate("void oldRetry()"); expect(await page.evaluate("writes.length")).toBe(3);
  await page.evaluate("window.failWrite=false"); await error.getByRole("button", { name: en["common.retry"], exact: true }).click();
  await expect(row(page, 2)).toHaveAttribute("data-read", "true"); await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(83);
});

test("MSG13 bulk read preserves unrelated local audience flags", async ({ page }) => {
  await ready(page);
  await page.evaluate("notificationStore.pushPlatformNotification({id:'notify-hidden-audience',type:'post_comment',audience:'owner',title:'Hidden audience',body:'Hidden',toast:false});currentNotifications.markAllRead()");
  await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(0);
  expect(await page.evaluate("notificationStore.listPlatformNotifications().find(x=>x.id==='notify-hidden-audience').is_read")).toBe(false);
  expect(await page.evaluate("currentNotifications.items.some(x=>x.id==='notify-hidden-audience')")).toBe(false);
});
