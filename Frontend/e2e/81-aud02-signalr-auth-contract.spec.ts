import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";

let bundle: string;
test.beforeAll(async () => {
  const signalr = JSON.stringify(path.resolve("node_modules/@microsoft/signalr/dist/esm/index.js").replaceAll("\\", "/"));
  const mocks: Record<string, string> = {
    "@/i18n": "export const t=k=>k;",
    "@/lib/api": "export const apiOrigin=()=>location.origin;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/lib/notification-requests": "export const currentNotificationRequests=()=>undefined;",
    "@microsoft/signalr": `import{HubConnectionBuilder as Actual,HttpError}from ${signalr};export * from ${signalr};
      export class HubConnectionBuilder extends Actual{withUrl(url,options){return super.withUrl(url,{...options,httpClient:{getCookieString(){return ''},send(){window.negotiations++;return Promise.reject(new HttpError('Denied',window.denial))}}})}build(){const hub=super.build(),start=hub.start.bind(hub);hub.start=()=>start().catch(error=>{window.lastFailure={type:error.errorType,status:error.statusCode,message:error.message};throw error});return hub}}`,
  };
  bundle = (await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `import{subscribePlatformNotificationRealtime}from'./src/services/platform-notification-realtime';import{setAccessToken}from'./src/lib/auth-token';import{setStoredAuth}from'./src/lib/auth-storage';window.negotiations=0;setAccessToken('A-token');setStoredAuth({token:'A-token',user:{id:'A',role:'RegisteredUser'}});window.release=subscribePlatformNotificationRealtime();` },
    bundle: true, write: false, platform: "browser", define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_NOTIFICATIONS_HUB_URL": '""' },
    plugins: [{ name: "real-signalr-denial", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "stub" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: mocks[path], resolveDir: process.cwd(), loader: "ts" }));
    } }],
  })).outputFiles[0].text;
});
for (const status of [401, 403, 500]) test(`actual SignalR ${status} negotiation wrapper preserves authentication versus transient failure handling`, async ({ page }) => {
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<html></html>" }));
  await page.goto("http://localhost:3000/real-signalr-denial"); await page.clock.install();
  await page.evaluate(status => Object.assign(window, { denial: status }), status);
  await page.addScriptTag({ content: bundle }); await expect.poll(() => page.evaluate("lastFailure?.type")).toBe("FailedToNegotiateWithServerError");
  expect(await page.evaluate("lastFailure.status")).toBeUndefined();
  await page.clock.runFor(120000); await page.evaluate("window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('focus'))"); await page.clock.runFor(30000);
  const attempts = await page.evaluate<number>("negotiations");
  if (status === 500) { expect(attempts).toBeGreaterThan(1); expect(attempts).toBeLessThanOrEqual(8); }
  else expect(attempts).toBe(1);
  await page.evaluate("release()");
});
