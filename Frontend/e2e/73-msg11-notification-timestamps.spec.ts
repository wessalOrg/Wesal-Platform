import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";
import { test, expect } from "@playwright/test";
import { buildNotificationRecoveryHarness, mount, id } from "./helpers/notification-recovery-harness";

test.beforeAll(buildNotificationRecoveryHarness);
for (const value of ["2020-03-01T12:30:00+02:00", "2020-03-01T10:30:00Z", "2020-03-01T05:30:00-05:00"]) {
  test(`MSG11 preserves delayed zoned occurrence: ${value}`, async ({ page }) => {
    await mount(page);
    await expect.poll(() => page.evaluate("currentNotifications.items.length")).toBe(40);
    await page.evaluate(value => (window as unknown as { actions: { incoming: (value: string) => void } }).actions.incoming(value), value);
    await expect.poll(() => page.evaluate("currentNotifications.items.find(x=>x.id.startsWith('notify-')).created_at")).toBe("2020-03-01T10:30:00.000Z");
  });
}
for (const value of [undefined, null, "", "invalid", "2020-03-01T12:30:00", "2020-02-30T12:30:00Z"]) {
  test(`MSG11 safe arrival fallback for ${String(value)}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2030-01-01T10:00:00Z"));
    await mount(page);
    await page.evaluate(value => (window as unknown as { actions: { incoming: (value: unknown) => void } }).actions.incoming(value), value);
    await expect.poll(() => page.evaluate("currentNotifications.items.find(x=>x.id.startsWith('notify-')).created_at")).toBe("2030-01-01T10:00:00.000Z");
  });
}
test("MSG11 out-of-order arrivals sort by occurrence without inventing identity", async ({ page }) => {
  await mount(page);
  await page.evaluate("actions.incoming('2020-04-01T00:00:00Z');actions.incoming('2020-03-01T00:00:00Z')");
  await expect.poll(() => page.evaluate("currentNotifications.items.filter(x=>x.id.startsWith('notify-')).map(x=>x.created_at)"))
    .toEqual(["2020-04-01T00:00:00.000Z", "2020-03-01T00:00:00.000Z"]);
});
test("MSG11 replay keeps occurrence and does not invent a server identity", async ({ page }) => {
  await mount(page);
  await page.evaluate("actions.incoming('2020-03-01T00:00:00Z');actions.incoming('2020-03-01T00:00:00Z')");
  await expect.poll(() => page.evaluate("currentNotifications.items.filter(x=>x.id.startsWith('notify-')).map(x=>x.created_at)"))
    .toEqual(["2020-03-01T00:00:00.000Z", "2020-03-01T00:00:00.000Z"]);
});
for (const lang of ["ar", "en"]) test(`MSG11 ${lang}: REST remains authoritative for timestamp and read state`, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2030-01-01T00:00:00Z"));
  await mount(page, { lang });
  await expect.poll(() => page.evaluate("currentNotifications.items.length")).toBe(40);
  await page.evaluate("rows[0].createdAt='2020-05-01T00:00:00Z';rows[0].isRead=true;entry().refreshList(true)");
  await expect.poll(() => page.evaluate("currentNotifications.items.find(x=>x.id===id(1)).created_at")).toBe("2020-05-01T00:00:00Z");
  await expect(page.getByTestId("platform-notification-" + id(1))).toHaveAttribute("data-read", "true");
  const days = Math.floor((Date.parse("2030-01-01T00:00:00Z") - Date.parse("2020-05-01T00:00:00Z")) / 86400000);
  await expect(page.getByTestId("platform-notification-" + id(1))).toContainText((lang === "ar" ? ar : en)["common.daysAgo"].replace("{count}", String(days)));
});

test("MSG11 immediate event retains occurrence and unread state", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2030-01-01T00:00:00Z")); await mount(page);
  await page.evaluate("actions.incoming('2030-01-01T00:00:00Z')");
  await expect.poll(() => page.evaluate("currentNotifications.items.find(x=>x.id.startsWith('notify-')).created_at")).toBe("2030-01-01T00:00:00.000Z");
  expect(await page.evaluate("currentNotifications.items.find(x=>x.id.startsWith('notify-')).is_read")).toBe(false);
});
