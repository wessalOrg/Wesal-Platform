import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";
import fs from "node:fs";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";

let bundle: string, styles = "";
test.beforeAll(async () => {
  const chunks = path.resolve(".next/static/chunks");
  styles = fs.readdirSync(chunks).filter(name => name.endsWith(".css"))
    .map(name => fs.readFileSync(path.join(chunks, name), "utf8")).filter(css => css.includes(".container-wesal")).join("\n");
  const mocks: Record<string, string> = {
    "next/link": "export default function Link({children,prefetch,...p}){return <a {...p}>{children}</a>}",
    "next/navigation": "export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({push(){}});export const usePathname=()=>'/admin/messages';",
    "@/components/layout/LanguageProvider": "export const useUiLang=()=>window.lang;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/hooks/useThreadDeliverySync": "export const useThreadDeliverySync=()=>{};",
    "@/hooks/useAccountAccess": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';export function useAccountAccess(){const a=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount);return{ready:true,authenticated:!!a,sessionKey:a?.userId??null,userId:a?.userId??null,displayName:a?.userId}}`,
    "@/hooks/useUnreadCount": "export const refreshUnreadCount=()=>Promise.resolve();",
    "@/i18n": `const catalogs=${JSON.stringify({ ar, en })};export const t=k=>catalogs[window.lang][k]??k;export const useT=()=>t;export const useTranslateLang=()=>window.lang;`,
    "@/services/conversation-realtime": `export const subscribeIncomingMessages=()=>()=>{};export const subscribeUnreadCounts=()=>()=>{};export const subscribeConversationReconnect=()=>()=>{};export const setConversationOpen=()=>{};export const markConversationReadOnHub=()=>{};
      export function subscribeConversationMessages(id,f){const entry={id,f};window.listeners.push(entry);return()=>{window.listeners=window.listeners.filter(e=>e!==entry)}}`,
    "@/lib/api": `import{ApiError}from'@/lib/api-error';import{getAccessToken}from'@/lib/auth-token';export const apiOrigin=()=>location.origin;
      export default{async get(p){if(p==='/admin/subscriptions')return{data:[]};if(p.endsWith('/unread-count'))return{data:{unreadCount:0}};
        if(p==='/conversations')return{data:{items:['A','B'].map(id=>({conversationId:id,kind:'HallBooking',hallId:window.direct?'':'hall-'+id,hallName:id,otherParticipantId:'peer-'+id,otherParticipantName:id,createdAt:'2026-11-28T10:00:00Z',unreadMessageCount:1,isUnread:true})),pageNumber:1,pageSize:100,totalCount:2,totalPages:1,hasNextPage:false}};
        if(p.endsWith('/messages')){const id=p.split('/')[2];return{data:{conversationId:id,hallId:window.direct?'':'hall-'+id,hallName:id,messages:[{id:'history-'+id,senderUserId:'peer-'+id,senderName:id,content:'History '+id,sentAt:'2026-11-28T10:00:00Z'},...(window.saved[id]||[])]}}}return{data:{}}},
      post(p,body,config={}){if(p.endsWith('/read')){window.reads.push(p);return Promise.resolve({data:{}})};
        return new Promise((resolve,reject)=>{const index=window.calls.length,id=p.includes('/admin/halls/')?p.split('/')[3].replace('hall-',''):p.split('/')[2];const call={path:p,body,id,token:getAccessToken(),settled:false,
          success(){this.settled=true;const m={id:'server-'+index,clientRequestId:body.clientRequestId,senderUserId:this.token.split('-token')[0],senderName:'Admin',content:body.content,sentAt:new Date(Date.now()+index).toISOString()};window.saved[id]??=[];window.saved[id].push(m);resolve({data:p.includes('/admin/halls/')?{messageId:m.id,conversationId:id,hallId:'hall-'+id,content:m.content,sentAt:m.sentAt,deliveryPending:false}:m})},
          fail(status=500){this.settled=true;reject(new ApiError('PRIVATE error',status))}};config.signal?.addEventListener('abort',()=>{call.aborted=true},{once:true});window.calls.push(call)})}};`,
  };
  async function compile() {
    const result = await build({ stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `import React,{StrictMode}from'react';import{createRoot}from'react-dom/client';
      import{useAdminMessages}from'./src/hooks/useAdminMessages';import View from'./src/components/admin/messages/AdminMessageThreadView';
      import{setAccessToken}from'./src/lib/auth-token';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';
      window.lang=new URLSearchParams(location.search).get('lang')||'en';window.direct=location.search.includes('direct');document.documentElement.dir=lang==='ar'?'rtl':'ltr';
      window.calls=[];window.reads=[];window.listeners=[];window.saved={};window.results=[];
      window.login=(id='admin-A')=>{const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,name:id,role:'Admin'}})};window.logout=clearAuthSession;login();
      window.emit=(id,message)=>listeners.filter(l=>l.id===id).forEach(l=>l.f({conversationId:id,message}));
      function Workspace(){const s=useAdminMessages();window.s=s;window.send=text=>{s.sendMessage(text).then(ok=>results.push(ok))};
        return <><output id='state'>{JSON.stringify({thread:s.thread,status:s.threadStatus,error:s.threadError,draft:s.draft,sending:s.sending})}</output>
          <nav>{s.items.map(i=><button key={i.id} onClick={()=>s.selectItem(i)}>{i.hallName}</button>)}</nav>
          {s.selectedItem&&<div style={{height:650,display:'flex'}}><View status={s.threadStatus} thread={s.thread} error={s.threadError} title={s.selectedItem.hallName} category='conversation' currentUserId={s.currentUserId} onRetryLoad={s.retryThread} onRetrySend={s.retrySend} onSend={text=>send(text)} draft={s.draft} onDraftChange={s.setDraft} composerEnabled={s.threadStatus==='ready'||s.threadStatus==='empty'} conversationId={s.thread?.conversationId||s.selectedItem.conversationId}/></div>}</>}
      let root=createRoot(document.getElementById('root'));window.unmount=()=>root.unmount();window.remount=()=>{root=createRoot(document.getElementById('root'));root.render(<StrictMode><Workspace/></StrictMode>)};root.render(<StrictMode><Workspace/></StrictMode>);` }, bundle: true, write: false, platform: "browser", jsx: "automatic", loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"development"' }, plugins: [{ name: "rec01-io", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path: n }) => n in mocks ? { path: n, namespace: "mock" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "mock" }, ({ path: n }) => ({ contents: mocks[n], loader: "tsx", resolveDir: process.cwd() }));
    } }] }); return result.outputFiles[0].text;
  }
  bundle = await compile();
});

async function mount(page: Page, query = "") {
  await page.route("**/*", r => new URL(r.request().url()).pathname === "/rec01"
    ? r.fulfill({ contentType: "text/html", body: '<html><head><style>' + styles + '</style></head><body><div id="root"></div><script>' + bundle + '</script></body></html>' }) : r.abort());
  await page.goto("/rec01" + query); await select(page, "A");
}
async function select(page: Page, id: string) {
  await page.getByRole("button", { name: id, exact: true }).click();
  await expect.poll(() => page.evaluate("s.thread?.conversationId")).toBe(id);
  await expect.poll(() => page.evaluate("s.threadStatus")).toBe("ready");
}
async function send(page: Page, text = "Outgoing A") {
  const count = await page.evaluate<number>("calls.length");
  await page.evaluate(t => { (window as unknown as { send: (t: string) => void }).send(t); }, text);
  await expect.poll(() => page.evaluate("calls.length")).toBe(count + 1);
}
async function settle(page: Page, index = 0, fail = 0) {
  await page.evaluate(({ index, fail }) => { const w = window as unknown as { calls: Array<{ fail: (n: number) => void; success: () => void }> }; if (fail) w.calls[index].fail(fail); else w.calls[index].success(); }, { index, fail });
}
async function assertB(page: Page) {
  await expect.poll(() => page.evaluate("s.thread?.conversationId")).toBe("B");
  await expect(page.getByTestId("admin-message-thread-body")).toContainText("History B");
  await expect(page.getByTestId("admin-message-thread-body")).not.toContainText("Outgoing A");
  await expect.poll(() => page.evaluate("s.threadError")).toBeNull();
}

for (const direct of [false, true]) {
  test(`T01 successful reconciliation ${direct}`, async ({ page }) => {
    await mount(page, direct ? "?direct" : ""); await send(page); await settle(page);
    await expect.poll(() => page.evaluate("s.thread.messages.filter(m=>m.content==='Outgoing A').map(m=>m.delivery)")).toEqual(["sent"]);
    expect(await page.evaluate("calls[0].path")).toBe(direct ? "/conversations/A/messages" : "/admin/halls/hall-A/messages");
    expect(await page.evaluate("calls[0].token")).toBe("admin-A-token");
    expect(await page.evaluate("s.thread.messages.find(m=>m.content==='Outgoing A').senderUserId")).toBe("admin-A");
  });
  for (const failure of [0, 500]) test(`T02/T03 delayed result ${failure} isolated ${direct}`, async ({ page }) => {
    await mount(page, direct ? "?direct" : ""); await send(page); await select(page, "B"); await page.locator("textarea").fill("B draft");
    await settle(page, 0, failure); await expect.poll(() => page.evaluate("results.length")).toBe(1); await assertB(page);
    await expect(page.locator("textarea")).toHaveValue("B draft");
  });
  for (const failure of [0, 500]) test(`T04/T05 delayed retry ${failure} isolated ${direct}`, async ({ page }) => {
    await mount(page, direct ? "?direct" : ""); await send(page); await settle(page, 0, 500);
    await expect.poll(() => page.evaluate("s.thread.messages.find(m=>m.delivery==='failed')?.id")).toBeTruthy();
    await page.evaluate("s.retrySend(s.thread.messages.find(m=>m.delivery==='failed').id)"); await expect.poll(() => page.evaluate("calls.length")).toBe(2);
    await select(page, "B"); await settle(page, 1, failure); await assertB(page);
  });
}
for (const reverse of [false, true]) test(`T06/T08/T26 A B A overlapping ${reverse}`, async ({ page }) => {
  await mount(page); await send(page); await select(page, "B"); await send(page, "Outgoing B"); await select(page, "A"); await send(page, "New A");
  await settle(page, reverse ? 2 : 0); await settle(page, 1, 500); await settle(page, reverse ? 0 : 2);
  await expect.poll(() => page.evaluate("results.length")).toBe(3); await expect.poll(() => page.evaluate("s.thread.conversationId")).toBe("A");
  await expect(page.getByTestId("admin-message-thread-body")).toContainText("New A");
  await expect(page.getByTestId("admin-message-thread-body")).not.toContainText("Outgoing B");
  await expect(page.getByTestId("admin-message-thread-body")).not.toContainText("Outgoing A");
});
for (const failed of [false, true]) test(`T07/T09/T10 concurrent out of order ${failed}`, async ({ page }) => {
  await mount(page); await send(page, "first"); await send(page, "second"); await settle(page, 1); await settle(page, 0, failed ? 500 : 0);
  await expect.poll(() => page.evaluate("results.length")).toBe(2);
  expect(await page.evaluate("s.thread.messages.filter(m=>['first','second'].includes(m.content)).map(m=>({content:m.content,delivery:m.delivery}))"))
    .toEqual(expect.arrayContaining([{ content: "first", delivery: failed ? "failed" : "sent" }, { content: "second", delivery: "sent" }]));
  expect(await page.evaluate("s.thread.messages.length")).toBe(3);
});
for (const transition of ["logout()", "login('admin-B')", "logout();login('admin-A')", "unmount();remount()"])
  for (const failure of [0, 500]) test(`T11/T12/T13/T14 ${transition} ${failure}`, async ({ page }) => {
    await mount(page); await send(page); await page.evaluate(transition); if (transition !== "logout()") await select(page, "B");
    await settle(page, 0, failure); await expect.poll(() => page.evaluate("results.length")).toBe(1);
    if (transition === "logout()") await expect(page.getByTestId("admin-message-thread")).toHaveCount(0); else await assertB(page);
  });
for (const order of ["before", "after", "duplicate", "failed-http"]) test(`T15/T16/T17 socket/REST ${order}`, async ({ page }) => {
  await mount(page, "?direct"); await send(page);
  const emit = () => page.evaluate("emit('A',{id:'server-0',clientRequestId:calls[0].body.clientRequestId,senderUserId:'admin-A',senderName:'Admin',content:'Outgoing A',sentAt:'2026-11-28T11:00:00Z',delivery:'sent'})");
  if (order === "before" || order === "failed-http") await emit(); await settle(page, 0, order === "failed-http" ? 500 : 0); await emit(); if (order === "duplicate") await emit();
  await expect.poll(() => page.evaluate("s.thread.messages.filter(m=>m.content==='Outgoing A').length")).toBe(1);
  await expect.poll(() => page.evaluate("s.thread.messages.find(m=>m.content==='Outgoing A').delivery")).toBe("sent");
});
test("T18/T19 reopening A retrieves accepted send", async ({ page }) => {
  await mount(page); await send(page); await select(page, "B"); await settle(page); await expect.poll(() => page.evaluate("results.length")).toBe(1); await assertB(page);
  await select(page, "A"); await expect(page.getByTestId("admin-message-thread-body")).toContainText("Outgoing A"); expect(await page.evaluate("calls.length")).toBe(1);
});
test("T20 preserves newer draft", async ({ page }) => {
  await mount(page); await page.locator("textarea").fill("Outgoing A"); await send(page); await page.locator("textarea").fill("New draft"); await settle(page);
  await expect.poll(() => page.evaluate("results.length")).toBe(1); await expect(page.locator("textarea")).toHaveValue("New draft");
});
test("T20 newly typed identical text is a new draft, not the submitted draft", async ({ page }) => {
  await mount(page); await page.locator("textarea").fill("Outgoing A"); await send(page);
  await page.locator("textarea").fill(""); await page.locator("textarea").fill("Outgoing A"); await settle(page);
  await expect.poll(() => page.evaluate("results.length")).toBe(1); await expect(page.locator("textarea")).toHaveValue("Outgoing A");
});
test("T08/T20 stale finally cannot reset the new conversation's sending flag", async ({ page }) => {
  await mount(page); await send(page); await select(page, "B"); await send(page, "Outgoing B");
  await settle(page); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  await expect.poll(() => page.evaluate("s.sending")).toBe(true); await settle(page, 1);
  await expect.poll(() => page.evaluate("s.sending")).toBe(false); await expect.poll(() => page.evaluate("s.thread.conversationId")).toBe("B");
});
test("T07 pending count remains active until every current operation settles", async ({ page }) => {
  await mount(page); await send(page, "first"); await send(page, "second"); await settle(page, 1);
  await expect.poll(() => page.evaluate("results.length")).toBe(1); await expect.poll(() => page.evaluate("s.sending")).toBe(true);
  await settle(page); await expect.poll(() => page.evaluate("s.sending")).toBe(false);
});
test("T21 double retry preserves identity", async ({ page }) => {
  await mount(page, "?direct"); await send(page); await settle(page, 0, 500);
  await expect.poll(() => page.evaluate("s.thread.messages.find(m=>m.delivery==='failed')?.id")).toBeTruthy();
  await page.evaluate("{const id=s.thread.messages.find(m=>m.delivery==='failed').id;s.retrySend(id);s.retrySend(id)}"); await expect.poll(() => page.evaluate("calls.length")).toBe(2);
  expect(await page.evaluate("calls[0].body.clientRequestId===calls[1].body.clientRequestId")).toBe(true); await settle(page, 1);
  await expect.poll(() => page.evaluate("s.thread.messages.filter(m=>m.content==='Outgoing A').length")).toBe(1);
});
test("T11 supported abort is requested but an uncancellable success stays harmless", async ({ page }) => {
  await mount(page, "?direct"); await send(page); await select(page, "B");
  await expect.poll(() => page.evaluate("calls[0].aborted")).toBe(true); await settle(page);
  await expect.poll(() => page.evaluate("results.length")).toBe(1); await assertB(page);
});
test("T21 a callback retained from the failed render cannot resend a delivered message", async ({ page }) => {
  await mount(page, "?direct"); await send(page); await settle(page, 0, 500);
  await expect.poll(() => page.evaluate("s.thread.messages.find(m=>m.delivery==='failed')?.id")).toBeTruthy();
  await page.evaluate("{window.oldRetry=s.retrySend;window.failedId=s.thread.messages.find(m=>m.delivery==='failed').id;oldRetry(failedId)}");
  await expect.poll(() => page.evaluate("calls.length")).toBe(2); await settle(page, 1);
  await expect.poll(() => page.evaluate("s.thread.messages.find(m=>m.content==='Outgoing A').delivery")).toBe("sent");
  await page.evaluate("oldRetry(failedId)"); expect(await page.evaluate("calls.length")).toBe(2);
  await expect.poll(() => page.evaluate("s.thread.messages.filter(m=>m.content==='Outgoing A').length")).toBe(1);
});
test("T25 current 401 uses localized existing error flow", async ({ page }) => {
  await mount(page); await send(page); await settle(page, 0, 401); await expect.poll(() => page.evaluate("s.threadError")).toBeTruthy();
  await expect(page.locator("#state")).not.toContainText("PRIVATE"); await expect.poll(() => page.evaluate("s.thread.messages.find(m=>m.delivery==='failed')?.content")).toBe("Outgoing A");
});
for (const width of [390, 1366]) for (const lang of ["ar", "en"]) test(`T23/T24/T27 read context ${lang} ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await mount(page, "?lang=" + lang); await send(page); await select(page, "B");
  await expect.poll(() => page.evaluate("reads.filter(p=>p==='/conversations/B/read').length")).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate("s.items.filter(i=>i.conversationId==='B').map(i=>i.isUnread)")).toEqual([false]);
  const count = await page.evaluate("reads.filter(p=>p==='/conversations/A/read').length"); await settle(page); await expect.poll(() => page.evaluate("results.length")).toBe(1); await assertB(page);
  expect(await page.evaluate("reads.filter(p=>p==='/conversations/A/read').length")).toBe(count); await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
});
test("T09 acknowledgements in the same millisecond cannot replace the newer inbox preview", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-28T14:00:00Z"));
  await mount(page); await send(page, "first"); await send(page, "second");
  await settle(page, 1); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  await expect.poll(() => page.evaluate("s.items.find(i=>i.conversationId==='A').preview")).toBe("second");
  await settle(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(2);
  await expect.poll(() => page.evaluate("s.items.find(i=>i.conversationId==='A').preview")).toBe("second");
  await expect.poll(() => page.evaluate("s.thread.conversationId")).toBe("A");
  expect(await page.evaluate("s.thread.messages.length")).toBe(3);
});
