import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";

let bundle: string;
test.beforeAll(async () => {
  const mocks: Record<string, string> = {
    "@/lib/api": "export const apiOrigin=()=>location.origin;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/services/conversations-mock": "export const subscribeMockMessages=()=>()=>undefined;",
    "@/lib/conversation-mapper": "export const mapRealtimeMessageDto=d=>d&&d.conversationId?d:null;",
    "@microsoft/signalr": `export const HubConnectionState={Disconnected:'Disconnected',Connected:'Connected',Connecting:'Connecting',Reconnecting:'Reconnecting'};
      export class HubConnectionBuilder{withUrl(url,options){this.options=options;return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){
        const handlers={};
        const hub={options:this.options,state:'Disconnected',starts:0,stops:0,joins:0,
          on(n,f){handlers[n]=f},off(){},onreconnected(f){this.reconnected=f},onclose(f){this.closed=f},
          stop(){this.stops++;this.state='Disconnected';return Promise.resolve()},
          invoke(name,id){this.joins++;this.lastJoin=id;return Promise.resolve()},
          start(){this.starts++;window.starts++;this.state='Connecting';const failure=window.failures.shift();
            return new Promise((resolve,reject)=>{
              const settle=()=>{
                if(failure){this.state='Disconnected';const e=new Error('Offline');if(typeof failure==='number')e.statusCode=failure;reject(e)}
                else{this.state='Connected';resolve()}
              };
              if(window.holdStart)window.pendingStarts.push(settle);else settle();
            });
          }};
        window.hubs.push(hub);return hub}}`,
  };
  bundle = (await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "ts",
      contents: `import{subscribeIncomingMessages,subscribeConversationMessages}from'./src/services/conversation-realtime';
        import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';
        window.hubs=[];window.failures=window.seedFailures||[];window.starts=0;window.pendingStarts=[];window.subscriptions=[];
        window.subscribe=()=>{const stop=subscribeIncomingMessages(()=>{});window.subscriptions.push(stop)};
        window.subscribeThread=id=>{const stop=subscribeConversationMessages(id,()=>{});window.subscriptions.push(stop)};
        window.release=()=>window.subscriptions.pop()?.();
        window.login=(id='A')=>{const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,role:'RegisteredUser'}})};
        window.logout=clearAuthSession;window.login();window.subscribe();`,
    },
    bundle: true,
    write: false,
    platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "conversation-start-fixture",
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "stub" } : undefined);
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: mocks[path], resolveDir: process.cwd(), loader: "ts" }));
      },
    }],
  })).outputFiles[0].text;
});

async function mount(page: Page, failures: Array<string | number> = ["network"]) {
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<html><body></body></html>" }));
  await page.goto("http://localhost:3000/conversation-start-test");
  await page.clock.install();
  await page.evaluate(seed => Object.assign(window, { seedFailures: seed }), failures);
  await page.addScriptTag({ content: bundle });
  await expect.poll(() => page.evaluate("starts")).toBe(1);
}

test("AUD-04: initial failure recovers automatically for active conversation subscribers", async ({ page }) => {
  await mount(page);
  await page.clock.runFor(1000);
  expect(await page.evaluate("({built:hubs.length,starts})")).toEqual({ built: 1, starts: 2 });
});

test("AUD-04: resume signals recover after bounded retries without a start storm", async ({ page }) => {
  await mount(page, Array(20).fill("network"));
  await page.clock.runFor(120000);
  const starts = await page.evaluate<number>("starts");
  expect(starts).toBeGreaterThan(1);
  expect(starts).toBeLessThanOrEqual(7);
  await page.clock.runFor(300000);
  expect(await page.evaluate("starts")).toBe(starts);
  await page.evaluate("failures=[];window.dispatchEvent(new Event('online'))");
  await page.clock.runFor(1000);
  await expect.poll(() => page.evaluate("hubs[0].state")).toBe("Connected");
});

for (const event of ["online", "focus", "visibilitychange"]) {
  test(`AUD-04: ${event} recovers an eligible disconnected conversation subscriber`, async ({ page }) => {
    await mount(page, Array(20).fill("network"));
    await page.clock.runFor(120000);
    await page.evaluate(name => {
      (window as unknown as { failures: unknown[] }).failures = [];
      (name === "visibilitychange" ? document : window).dispatchEvent(new Event(name));
    }, event);
    await page.clock.runFor(1000);
    await expect.poll(() => page.evaluate("hubs[0].state")).toBe("Connected");
  });
}

for (const status of [401, 403]) {
  test(`AUD-04: authentication rejection ${status} does not retry the rejected conversation token`, async ({ page }) => {
    await mount(page, [status]);
    await page.clock.runFor(120000);
    await page.evaluate("window.dispatchEvent(new Event('online'))");
    await page.clock.runFor(1000);
    expect(await page.evaluate("starts")).toBe(1);
  });
}

for (const action of ["release()", "logout()", "login('B')", "logout();login('A')"]) {
  test(`AUD-04: cleanup cancels obsolete conversation retry after ${action}`, async ({ page }) => {
    await mount(page);
    await page.evaluate(action);
    await page.clock.runFor(120000);
    expect(await page.evaluate("starts")).toBe(1);
    expect(await page.evaluate("hubs[0].stops")).toBeGreaterThan(0);
  });
}

test("AUD-04: thread subscribers share one hub and do not overlap starts", async ({ page }) => {
  await mount(page);
  await page.evaluate("subscribeThread('thread-1');subscribe()");
  await page.clock.runFor(1000);
  expect(await page.evaluate("hubs.length")).toBe(1);
  expect(await page.evaluate("starts")).toBeLessThanOrEqual(2);
});
