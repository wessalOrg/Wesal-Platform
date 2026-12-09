import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";

let bundle: string;
test.beforeAll(async () => {
  const mocks: Record<string, string> = {
    "@/i18n": "export const t=k=>k;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/api": "export const apiOrigin=()=>location.origin;export default{get:async()=>({data:window.response})};",
  };
  bundle = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import{fetchNotificationsUnreadCount}from'./src/services/notifications';import{retainNotificationRequests}from'./src/lib/notification-requests';import{readNotificationAccount}from'./src/lib/notification-account';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';window.read=fetchNotificationsUnreadCount;window.login=(id='A')=>{const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,role:'RegisteredUser'}})};window.logout=clearAuthSession;window.login();window.owned=retainNotificationRequests(readNotificationAccount());window.entry=owned.entry;` },
    bundle: true, write: false, platform: "browser", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "notification-count-api", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "stub" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: mocks[path], resolveDir: process.cwd(), loader: "ts" }));
    } }],
  })).outputFiles[0].text;
});
async function mount(page: Page) {
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<html></html>" }));
  await page.goto("http://localhost:3000/count-validation"); await page.addScriptTag({ content: bundle });
}
for (const expression of ["{}", "null", "undefined", "[]", "''", "'3'", "-1", "NaN", "Infinity", "1.5", "Number.MAX_SAFE_INTEGER+1", "({count:-2})", "({unreadCount:'3'})"]) {
  test(`malformed count ${expression} is rejected and preserves the last authoritative value`, async ({ page }) => {
    await mount(page); await page.evaluate("window.response=7;entry.refreshUnread()");
    expect(await page.evaluate("entry.snapshot.unreadCount")).toBe(7);
    await page.evaluate(`window.response=${expression}`);
    expect(await page.evaluate("read().then(()=> 'accepted',()=> 'rejected')")).toBe("rejected");
    await page.evaluate("entry.refreshUnread()"); expect(await page.evaluate("entry.snapshot.unreadCount")).toBe(7);
  });
}
for (const expression of ["0", "5", "({count:0})", "({Count:2})", "({unreadCount:3})", "({UnreadCount:4})"]) {
  test(`existing valid count format ${expression} remains accepted`, async ({ page }) => {
    await mount(page); await page.evaluate(`window.response=${expression}`);
    const value = await page.evaluate<number>("read()"); expect(value).toBeGreaterThanOrEqual(0);
    await page.evaluate("entry.refreshUnread()"); expect(await page.evaluate("entry.snapshot.unreadCount")).toBe(value);
  });
}
test("unavailable initial count stays unknown and a later valid zero recovers", async ({ page }) => {
  await mount(page); await page.evaluate("window.response={};entry.refreshUnread()");
  expect(await page.evaluate("entry.snapshot.unreadCount")).toBe(null);
  await page.evaluate("window.response=0;entry.refreshUnread()"); expect(await page.evaluate("entry.snapshot.unreadCount")).toBe(0);
});
test("account switching cannot inherit a last valid authoritative count", async ({ page }) => {
  await mount(page); await page.evaluate("window.response=9;entry.refreshUnread()");
  await page.evaluate("login('B');window.response={};entry.refreshUnread()");
  // The retained entry is disposed and cannot mutate its old snapshot or the new account.
  expect(await page.evaluate("entry.current()")).toBe(false);
});
