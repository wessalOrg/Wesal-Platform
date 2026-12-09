import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";

let bundle: string;
test.beforeAll(async () => {
  const mocks: Record<string, string> = {
    "@/i18n": "export const t=k=>k;",
    "@/lib/api": "export const apiOrigin=()=>location.origin;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/lib/notification-requests": "export const currentNotificationRequests=()=>({refreshList:async()=>{window.refreshes++},refreshUnread:async()=>0});",
    "@microsoft/signalr": `export class HubConnectionBuilder{withUrl(url,options){this.options=options;return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){const handlers={};const hub={options:this.options,state:'Disconnected',starts:0,stops:0,joins:0,on(n,f){handlers[n]=f},onreconnected(f){this.reconnected=f},stop(){this.stops++;this.state='Disconnected';return Promise.resolve()},invoke(){this.joins++;return Promise.resolve()},emit(e){handlers.NotificationReceived(e)},start(){this.starts++;window.starts++;this.state='Connecting';const failure=window.failures.shift();return new Promise((resolve,reject)=>{const settle=()=>{if(failure){this.state='Disconnected';const e=new Error('Offline');if(typeof failure==='number')e.statusCode=failure;reject(e)}else{this.state='Connected';resolve()}};if(window.holdStart)window.pendingStarts.push(settle);else settle()})}};window.hubs.push(hub);return hub}}`,
  };
  bundle = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import{subscribePlatformNotificationRealtime}from'./src/services/platform-notification-realtime';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';import{listPlatformNotifications}from'./src/lib/platform-notifications-store';
    window.hubs=[];window.failures=window.seedFailures||[];window.starts=0;window.refreshes=0;window.pendingStarts=[];window.subscriptions=[];window.subscribe=()=>{const stop=subscribePlatformNotificationRealtime();window.subscriptions.push(stop)};window.release=()=>window.subscriptions.pop()?.();window.login=(id='A')=>{const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,role:'RegisteredUser'}})};window.logout=clearAuthSession;window.notifications=listPlatformNotifications;window.login();window.subscribe();` },
    bundle: true, write: false, platform: "browser", define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_NOTIFICATIONS_HUB_URL": '""' },
    plugins: [{ name: "notification-start-fixture", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "stub" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: mocks[path], resolveDir: process.cwd(), loader: "ts" }));
    } }],
  })).outputFiles[0].text;
});
async function mount(page: Page, failures: Array<string | number> = ["network"]) {
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<html><body></body></html>" }));
  await page.goto("http://localhost:3000/notification-start-test");
  await page.clock.install(); await page.evaluate(failures => Object.assign(window, { seedFailures: failures }), failures);
  await page.addScriptTag({ content: bundle }); await expect.poll(() => page.evaluate("starts")).toBe(1);
}
test("initial failure recovers automatically and reconciles existing REST state", async ({ page }) => {
  await mount(page); await page.clock.runFor(1000);
  await expect.poll(() => page.evaluate("hubs[0].joins")).toBe(1);
  expect(await page.evaluate("({built:hubs.length,starts,refreshes})")).toEqual({ built: 1, starts: 2, refreshes: 1 });
});
test("retry backoff is bounded and resume signals cannot create a start storm", async ({ page }) => {
  await mount(page, Array(20).fill("network"));
  await page.clock.runFor(120000);
  const starts = await page.evaluate<number>("starts"); expect(starts).toBeGreaterThan(1); expect(starts).toBeLessThanOrEqual(7);
  await page.clock.runFor(300000); expect(await page.evaluate("starts")).toBe(starts);
  await page.evaluate("for(let i=0;i<30;i++){window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'))}");
  await page.clock.runFor(1000); expect(await page.evaluate<number>("starts")).toBeLessThanOrEqual(starts + 1);
});
for (const event of ["online", "focus", "visibilitychange"]) test(`${event} recovers an eligible disconnected subscriber`, async ({ page }) => {
  await mount(page, Array(20).fill("network")); await page.clock.runFor(120000);
  await page.evaluate(event => { (window as unknown as { failures: unknown[] }).failures = []; (event === "visibilitychange" ? document : window).dispatchEvent(new Event(event)); }, event);
  await page.clock.runFor(1000); await expect.poll(() => page.evaluate("hubs[0].joins")).toBe(1);
});
for (const action of ["release()", "logout()", "login('B')", "logout();login('A')"]) test(`cleanup cancels obsolete retry after ${action}`, async ({ page }) => {
  await mount(page); await page.evaluate(action); await page.clock.runFor(120000);
  expect(await page.evaluate("starts")).toBe(1); expect(await page.evaluate("hubs[0].stops")).toBeGreaterThan(0);
});
test("multiple subscribers share one retry and cleanup only after the last release", async ({ page }) => {
  await mount(page); await page.evaluate("subscribe();release()"); await page.clock.runFor(1000);
  expect(await page.evaluate("({built:hubs.length,starts,joins:hubs[0].joins})")).toEqual({ built: 1, starts: 2, joins: 1 });
  await page.evaluate("release()"); expect(await page.evaluate("hubs[0].stops")).toBeGreaterThan(0);
});
for (const status of [401, 403]) test(`authentication rejection ${status} does not retry the rejected token`, async ({ page }) => {
  await mount(page, [status]); await page.clock.runFor(120000); await page.evaluate("window.dispatchEvent(new Event('online'))"); await page.clock.runFor(1000);
  expect(await page.evaluate("starts")).toBe(1);
});
test("pending start cannot overlap or join after logout", async ({ page }) => {
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<html></html>" })); await page.goto("http://localhost:3000/pending-notification-start");
  await page.clock.install(); await page.evaluate("window.holdStart=true"); await page.addScriptTag({ content: bundle });
  await page.evaluate("subscribe();for(let i=0;i<10;i++)window.dispatchEvent(new Event('focus'))"); await page.clock.runFor(10000);
  expect(await page.evaluate("starts")).toBe(1); await page.evaluate("logout();pendingStarts[0]()");
  await expect.poll(() => page.evaluate("hubs[0].stops")).toBeGreaterThan(0); expect(await page.evaluate("hubs[0].joins")).toBe(0);
});
test("recovered connection delivers once and established reconnect rejoins without restarting", async ({ page }) => {
  await mount(page); await page.clock.runFor(1000); await expect.poll(() => page.evaluate("hubs[0].joins")).toBe(1);
  await page.evaluate("hubs[0].emit({kind:'BookingCancelledForRequester',title:'Recovered',body:'Body'});hubs[0].reconnected()");
  await expect.poll(() => page.evaluate("hubs[0].joins")).toBe(2);
  expect(await page.evaluate("notifications().filter(x=>x.title==='Recovered').length")).toBe(1);
  expect(await page.evaluate("starts")).toBe(2);
});
test("offline retry waits for online rather than repeatedly starting a transport", async ({ page }) => {
  await mount(page); await page.evaluate("Object.defineProperty(navigator,'onLine',{configurable:true,value:false})");
  await page.clock.runFor(120000); expect(await page.evaluate("starts")).toBe(1);
  await page.evaluate("Object.defineProperty(navigator,'onLine',{configurable:true,value:true});window.dispatchEvent(new Event('online'))");
  await page.clock.runFor(1000); await expect.poll(() => page.evaluate("hubs[0].joins")).toBe(1);
});
test("same-account relogin creates a new session transport and old cleanup cannot release it", async ({ page }) => {
  await mount(page); await page.evaluate("logout();login('A');subscribe();release();subscribe()");
  await page.clock.runFor(120000);
  expect(await page.evaluate("hubs[0].starts")).toBe(1);
  expect(await page.evaluate("hubs.at(-1).options.accessTokenFactory()")).toBe("A-token");
  expect(await page.evaluate("hubs.at(-1).joins")).toBe(1);
});
