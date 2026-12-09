import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";

let script: string;
test.beforeAll(async () => {
  const mocks: Record<string, string> = {
    "next/navigation": "export const useRouter=()=>window.router;",
    "@/components/auth/AuthProvider": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';export function useAuth(){const a=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount);return{session:{isAuthenticated:!!a,role:a?'RegisteredUser':'Guest'},status:'ready',isLoggingOut:false}}`,
    "@/components/messages/MessagesInboxProvider": "export const useOptionalMessagesInbox=()=>window.inbox;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/i18n": "export const t=k=>k;",
    "@/lib/api": `import{ApiError}from'@/lib/api-error';import{getAccessToken}from'@/lib/auth-token';export const apiOrigin=()=>location.origin;
      export default{post(path,body,config={}){return new Promise((resolve,reject)=>{const call={path,body,token:getAccessToken(),signal:config.signal,aborted:false,settled:false,
        succeed(value){this.settled=true;resolve({data:value})},fail(status=500){this.settled=true;reject(new ApiError('PRIVATE transport details',status))}};
        config.signal?.addEventListener('abort',()=>{call.aborted=true;if(!window.ignoreAbort){call.settled=true;reject(new DOMException('Aborted','AbortError'))}},{once:true});window.calls.push(call)})}};`,
  };
  const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import React,{StrictMode,useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';
    import{useStartContentConversation}from'./src/hooks/useStartContentConversation';import{useStartProfessionalConversation}from'./src/hooks/useStartProfessionalConversation';
    import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';
    import{readAuthenticatedAccount}from'./src/lib/authenticated-account';import{readConversationContext,subscribeConversationContext,clearConversationContext}from'./src/lib/conversation-context';
    window.calls=[];window.results=[];window.opened=[];window.paths=[];window.errors=[];window.starts={};window.ignoreAbort=true;window.mounted={one:true,two:true};window.ui={selected:null,draft:'original draft',revision:0};
    window.router={push:p=>{paths.push(p)}};window.notify=()=>{window.ui={...ui,revision:ui.revision+1};window.dispatchEvent(new Event('ui'))};
    window.inbox={canUseMessaging:true,openInbox(id,draft){opened.push(id);ui.selected=id;if(draft!==undefined)ui.draft=draft;notify()}};
    window.login=(id='A',suffix='token')=>{const token=id+'-'+suffix;setAccessToken(token);setStoredAuth({token,user:{id,role:'RegisteredUser',name:id}})};window.logout=clearAuthSession;login();
    window.account=readAuthenticatedAccount;window.context=readConversationContext;window.clearContext=()=>clearConversationContext(account());
    window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
    function Initiator({name}){const content=useStartContentConversation(),profile=useStartProfessionalConversation();starts[name]=(kind,id,provider)=>{const options={providerUserId:provider,draft:'draft '+id,onNavigated:window.handoff?()=>window.handoff(name):undefined};const promise=kind==='profile'?profile.start(id):content.start(kind,id,options);promise.then(r=>results.push(r));};
      return <section data-testid={name} data-starting={String(content.starting||profile.starting)}><span>{name}</span><output>{content.error||profile.error||''}</output></section>}
    function Workspace(){useSyncExternalStore(f=>{window.addEventListener('ui',f);return()=>window.removeEventListener('ui',f)},()=>window.ui);const context=useSyncExternalStore(subscribeConversationContext,readConversationContext);
      return <>{mounted.one&&<Initiator name='one'/>}{mounted.two&&<Initiator name='two'/>}<output id='state'>{JSON.stringify({selected:ui.selected,target:context?.target,contextConversation:context?.conversationId})}</output><textarea aria-label='draft' value={ui.draft} onChange={e=>{ui.draft=e.target.value;notify()}}/></>}
    window.mount=(name,value)=>{mounted[name]=value;notify()};createRoot(document.getElementById('root')).render(<StrictMode><Workspace/></StrictMode>);` },
    bundle: true, write: false, platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"development"' }, plugins: [{ name: "rec02-boundaries", setup(b) {
      b.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "mock" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: process.cwd() }));
      b.onLoad({ filter: /[\\/]lib[\\/]authenticated-account\.ts$/ }, a => ({ loader: "ts", contents: fs.readFileSync(a.path, "utf8")
        .replace("listeners.add(listener);", "listeners.add(listener); window.authSubscriptions = listeners.size;")
        .replace("listeners.delete(listener);", "listeners.delete(listener); window.authSubscriptions = listeners.size;") }));
    } }] }); script = bundle.outputFiles[0].text;
});
async function mount(page: Page) {
  await page.route("**/*", r => r.fulfill({ contentType: "text/html", body: "<html><div id='root'></div></html>" }));
  await page.goto("/rec02"); await page.addScriptTag({ content: script }); await expect(page.getByTestId("one")).toBeVisible(); await expect.poll(() => page.evaluate("authSubscriptions")).toBeGreaterThan(0);
}
async function start(page: Page, kind = "post", id = "content-one", provider = "provider-one", owner = "one") {
  const before = await page.evaluate<number>("calls.length");
  await page.evaluate(({ kind, id, provider, owner }) => { const w = window as unknown as { starts: Record<string, (k: string, i: string, p: string) => void> }; w.starts[owner](kind, id, provider); }, { kind, id, provider, owner });
  await expect.poll(() => page.evaluate("calls.length")).toBe(before + 1); return before;
}
async function settle(page: Page, index: number, conversationId = "thread-one", status = 0) {
  await page.evaluate(({ index, conversationId, status }) => { const w = window as unknown as { calls: Array<{ succeed: (v: unknown) => void; fail: (s: number) => void }> }; if (status) w.calls[index].fail(status); else w.calls[index].succeed({ conversationId }); }, { index, conversationId, status });
}
async function open(page: Page, kind = "post", id = "content-one", provider = "provider-one", owner = "one", conversation = "thread-one") {
  const primary = await start(page, kind, id, provider, owner); await settle(page, primary, conversation);
  await expect.poll(() => page.evaluate("ui.selected")).toBe(conversation);
  await expect.poll(() => page.evaluate("calls.length")).toBe(primary + 2);
  await expect(page.getByTestId(owner)).toHaveAttribute("data-starting", "false"); return primary + 1;
}

test("T05 logout after primary completion aborts its outstanding link", async ({ page }) => {
  await mount(page); const link = await open(page); await page.evaluate("logout()");
  await expect.poll(() => page.evaluate(`calls[${link}].aborted`)).toBe(true);
});
test("AUD01 successful dialog handoff retains background linking after intentional unmount", async ({ page }) => {
  await mount(page); await page.evaluate("window.handoff=name=>mount(name,false)");
  const primary = await start(page, "offer"); await settle(page, primary, "thread-one");
  await expect.poll(() => page.evaluate("calls.length")).toBe(primary + 2); const link = primary + 1;
  await expect(page.getByTestId("one")).toHaveCount(0);
  expect(await page.evaluate(`calls[${link}].aborted`)).toBe(false);
  await settle(page, link); expect(await page.evaluate("ui.selected")).toBe("thread-one");
  expect(await page.evaluate("errors")).toEqual([]);
});
test("AUD01 handed-off background link still cancels when the continuous session ends", async ({ page }) => {
  await mount(page); await page.evaluate("window.handoff=name=>mount(name,false)");
  const primary = await start(page, "offer"); await settle(page, primary, "thread-one");
  await expect.poll(() => page.evaluate("calls.length")).toBe(primary + 2); const link = primary + 1;
  await page.evaluate("logout();login('A')");
  await expect.poll(() => page.evaluate(`calls[${link}].aborted`)).toBe(true);
});
for (const kind of ["post", "offer"]) {
  test(`T01/T02/T03/T04 ${kind}: fast open retains ownership until linking settles`, async ({ page }) => {
    await mount(page); const baseline = await page.evaluate<number>("authSubscriptions"); const link = await open(page, kind, "id /exact");
    expect(await page.evaluate(`({path:calls[${link}].path,token:calls[${link}].token,body:calls[${link}].body,sameSignal:calls[${link}].signal===calls[0].signal})`))
      .toEqual({ path: `/${kind}s/id%20%2Fexact/conversation`, token: "A-token", body: {}, sameSignal: true });
    expect(await page.evaluate(`calls[${link}].settled`)).toBe(false);
    await expect.poll(() => page.evaluate("authSubscriptions")).toBe(baseline + 2);
    await settle(page, link); await expect.poll(() => page.evaluate("authSubscriptions")).toBe(baseline + 1);
    expect(await page.evaluate("({selected:ui.selected,target:context().target,conversation:context().conversationId})"))
      .toEqual({ selected: "thread-one", target: { kind, id: "id /exact" }, conversation: "thread-one" });
    expect(await page.evaluate("errors")).toEqual([]);
  });
  for (const transition of ["logout()", "login('B')", "logout();login('A')", "login('A','renewed')"]) for (const failure of [0, 401, 500]) {
    test(`T06-T10/T19 ${kind} late ${failure} after ${transition}`, async ({ page }) => {
      await mount(page); const link = await open(page, kind); await page.evaluate(transition);
      await expect.poll(() => page.evaluate(`calls[${link}].aborted`)).toBe(true);
      const state = await page.evaluate("JSON.stringify({opened,paths,selected:ui.selected,target:context()?.target,draft:ui.draft})");
      await settle(page, link, "obsolete-thread", failure);
      expect(await page.evaluate("JSON.stringify({opened,paths,selected:ui.selected,target:context()?.target,draft:ui.draft})")).toBe(state);
      expect(await page.evaluate("errors")).toEqual([]); await expect(page.getByTestId("one").locator("output")).toBeEmpty();
    });
  }
  test(`T11/T12/T15/T16/T18 ${kind}: late linking cannot replace the newer target`, async ({ page }) => {
    await mount(page); const old = await open(page, kind, "old"); const next = await open(page, kind === "post" ? "offer" : "post", "latest", "provider-one");
    expect(await page.evaluate(`calls[${old}].aborted`)).toBe(false);
    await settle(page, next); await settle(page, old, "wrong-thread");
    expect(await page.evaluate("context().target.id")).toBe("latest"); expect(await page.evaluate("opened")).toEqual(["thread-one", "thread-one"]);
  });
}
test("T13/T14/T23 independent completed inquiries keep their own owner lifetimes", async ({ page }) => {
  await mount(page); const first = await open(page, "post", "one", "provider-one", "one");
  const second = await open(page, "offer", "two", "provider-two", "two", "thread-two");
  await page.evaluate("mount('one',false)"); await expect.poll(() => page.evaluate(`calls[${first}].aborted`)).toBe(true);
  expect(await page.evaluate(`calls[${second}].aborted`)).toBe(false); await settle(page, second, "thread-two"); await settle(page, first);
  expect(await page.evaluate("ui.selected")).toBe("thread-two"); expect(await page.evaluate("context().target.id")).toBe("two");
});
for (const status of [0, 401, 500]) test(`T17/T20/T21/T22 background ${status} preserves navigation and edited draft`, async ({ page }) => {
  await mount(page); const link = await open(page); await page.getByRole("textbox").fill("new unsent draft");
  await settle(page, link, "unexpected-thread", status); await expect(page.getByRole("textbox")).toHaveValue("new unsent draft");
  expect(await page.evaluate("opened")).toEqual(["thread-one"]); expect(await page.evaluate("paths")).toEqual([]);
  await expect(page.getByTestId("one").locator("output")).toBeEmpty(); expect(await page.evaluate("errors")).toEqual([]);
});
test("T23/T24 unmount releases background subscriptions even if cancellation is ignored", async ({ page }) => {
  await mount(page); const link = await open(page); await page.evaluate("mount('one',false);mount('two',false);clearContext()");
  await expect.poll(() => page.evaluate("authSubscriptions")).toBe(0); await settle(page, link);
  expect(await page.evaluate("authSubscriptions")).toBe(0); expect(await page.evaluate("opened")).toEqual(["thread-one"]);
});
test("T24/T25 repeated successful linking releases monitoring without duplicate requests", async ({ page }) => {
  await mount(page); const baseline = await page.evaluate<number>("authSubscriptions");
  for (let i = 0; i < 4; i++) { const link = await open(page, i % 2 ? "offer" : "post", "item-" + i); await settle(page, link); await expect.poll(() => page.evaluate("authSubscriptions")).toBe(baseline + 1); }
  expect(await page.evaluate("calls.length")).toBe(8); expect(await page.evaluate("opened.length")).toBe(4);
});
test("T26 pending primary still belongs to the newest inquiry", async ({ page }) => {
  await mount(page); await start(page); await start(page, "offer", "latest", "provider-two", "two");
  expect(await page.evaluate("calls[0].aborted")).toBe(true); await settle(page, 0, "obsolete");
  expect(await page.evaluate("calls.length")).toBe(2); expect(await page.evaluate("opened")).toEqual([]);
  await settle(page, 1, "latest-thread"); await expect.poll(() => page.evaluate("ui.selected")).toBe("latest-thread");
  await settle(page, 2, "latest-thread"); expect(await page.evaluate("context().target.id")).toBe("latest");
});
test("T21 primary authentication denial preserves the existing login flow", async ({ page }) => {
  await mount(page); await start(page); await settle(page, 0, "", 401); await expect.poll(() => page.evaluate("paths.length")).toBe(1);
  expect(await page.evaluate("opened")).toEqual([]); expect(await page.evaluate("calls.length")).toBe(1);
});
test("T16/T18 completion of an older link cannot finish a newer pending primary", async ({ page }) => {
  await mount(page); const old = await open(page); const primary = await start(page, "offer", "latest");
  await settle(page, old, "obsolete-thread"); await expect(page.getByTestId("one")).toHaveAttribute("data-starting", "true");
  expect(await page.evaluate(`calls[${primary}].aborted`)).toBe(false); expect(await page.evaluate("opened")).toEqual(["thread-one"]);
  await settle(page, primary, "latest-thread"); await expect.poll(() => page.evaluate("ui.selected")).toBe("latest-thread");
  await settle(page, primary + 1); expect(await page.evaluate("context().target")).toEqual({ kind: "offer", id: "latest" });
});
test("T05/T10 abort-aware transport releases its request without an unhandled failure", async ({ page }) => {
  await mount(page); await page.evaluate("window.ignoreAbort=false"); const link = await open(page); await page.evaluate("logout()");
  await expect.poll(() => page.evaluate(`calls[${link}].aborted && calls[${link}].settled`)).toBe(true);
  expect(await page.evaluate("errors")).toEqual([]); await expect(page.getByTestId("one").locator("output")).toBeEmpty();
});
test("T22/T24 primary failure releases its monitor and leaves no linking request", async ({ page }) => {
  await mount(page); const baseline = await page.evaluate<number>("authSubscriptions"); await start(page); await settle(page, 0, "", 500);
  await expect(page.getByTestId("one").locator("output")).not.toBeEmpty();
  await expect.poll(() => page.evaluate("authSubscriptions")).toBe(baseline);
  expect(await page.evaluate("calls.length")).toBe(1); expect(await page.evaluate("opened")).toEqual([]);
  await expect(page.getByTestId("one")).not.toContainText("PRIVATE");
});
test("T22/T24 network failure releases background ownership without changing the conversation", async ({ page }) => {
  await mount(page); const baseline = await page.evaluate<number>("authSubscriptions"); const link = await open(page);
  await page.evaluate(i => { (window as unknown as { calls: Array<{ fail: (s: number) => void }> }).calls[i].fail(0); }, link);
  await expect.poll(() => page.evaluate("authSubscriptions")).toBe(baseline + 1);
  expect(await page.evaluate("ui.selected")).toBe("thread-one"); expect(await page.evaluate("paths")).toEqual([]);
  await expect(page.getByTestId("one").locator("output")).toBeEmpty(); expect(await page.evaluate("errors")).toEqual([]);
});
test("T25 duplicate clicks cannot create a second primary or content-linking POST", async ({ page }) => {
  await mount(page); await start(page); await page.evaluate("starts.one('post','content-one','provider-one')");
  await expect.poll(() => page.evaluate("results.length")).toBe(1); expect(await page.evaluate("calls.length")).toBe(1);
  await settle(page, 0); await expect.poll(() => page.evaluate("ui.selected")).toBe("thread-one");
  expect(await page.evaluate("calls.length")).toBe(2); await settle(page, 1);
  expect(await page.evaluate("opened")).toEqual(["thread-one"]); expect(await page.evaluate("calls.length")).toBe(2);
});
