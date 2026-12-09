import { expect, test, type Page, type Request } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";

let bundle: string, styles = "";
test.beforeAll(async () => {
  const chunks = path.resolve(".next/static/chunks");
  styles = fs.readdirSync(chunks).filter(file => file.endsWith(".css"))
    .map(file => fs.readFileSync(path.join(chunks, file), "utf8")).filter(css => css.includes(".container-wesal")).join("\n");
  const mocks: Record<string, string> = {
    "next/link": "export default function Link({children,prefetch,...props}){return <a {...props}>{children}</a>}",
    "next/navigation": `import{useSyncExternalStore}from'react';const subscribe=f=>{window.addEventListener('ui',f);return()=>window.removeEventListener('ui',f)};
      export const usePathname=()=>useSyncExternalStore(subscribe,()=>window.ui.path);export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({push:p=>window.navigations.push(p)});`,
    "@/components/layout/LanguageProvider": "export const useUiLang=()=>window.lang;",
    "@/components/brand/MabroukFigure": "export default()=>null;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/hooks/useOwnedHallAccess": "import{UNLOCKED_HALL_ACCESS}from'@/lib/hall-access';export const useOwnedHallAccess=()=>({flagsReady:true,access:UNLOCKED_HALL_ACCESS});",
    "@/components/messages/OwnerConfirmPaymentBar": "export default()=>null;",
    "@/hooks/useAccountAccess": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useAccountAccess(){const a=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount),u=getStoredAuth()?.user;
        return{ready:true,authenticated:!!a,sessionKey:a?.userId??null,userId:a?.userId??null,displayName:u?.name,role:u?.role,isProfessional:['EventCoordinator','Photographer'].includes(u?.role),isHallOwner:u?.role==='HallOwner',isAdmin:u?.role==='Admin'}}`,
    "@/i18n": `const catalogs=${JSON.stringify({ ar, en })};export const t=(key,vars={})=>Object.entries(vars).reduce((s,[k,v])=>s.replaceAll('{'+k+'}',String(v)),catalogs[window.lang][key]??key);export const useT=()=>t;export const useTranslateLang=()=>window.lang;`,
    "@/lib/api": `import{ApiError}from'@/lib/api-error';import{getAccessToken}from'@/lib/auth-token';export const apiOrigin=()=>location.origin;
      async function call(method,p,body,c={}){const url=new URL('/api/v1'+p,location.origin);Object.entries(c.params||{}).forEach(([k,v])=>url.searchParams.set(k,v));
        const response=await fetch(url,{method,signal:c.signal,headers:{Authorization:'Bearer '+getAccessToken(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
        if(!response.ok)throw new ApiError('errors.request',response.status);return{data:response.status===204?undefined:await response.json()}}
      export default{get:(p,c)=>call('GET',p,undefined,c),post:(p,b,c)=>call('POST',p,b,c)};`,
    "@microsoft/signalr": `export const HubConnectionState={Connected:'Connected',Disconnected:'Disconnected',Connecting:'Connecting',Reconnecting:'Reconnecting'};
      export class HubConnectionBuilder{withUrl(url,options){this.options=options;return this}withAutomaticReconnect(){return this}configureLogging(){return this}
        build(){const handlers=new Map();const hub={state:'Disconnected',options:this.options,calls:[],stopCalls:0,
          on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},onreconnected(f){this.reconnected=f},onclose(f){this.closed=f},
          start(){if(window.deferHubStart){this.state='Connecting';return new Promise(resolve=>{this.finishStart=()=>{this.state='Connected';resolve()}})}this.state='Connected';return Promise.resolve()},stop(){this.state='Disconnected';this.stopCalls++;return Promise.resolve()},
          invoke(method,...args){const call={method,args,token:this.options.accessTokenFactory()};this.calls.push(call);window.hubCalls.push(call);return Promise.resolve()},
          emit(n,data){handlers.get(n)?.(data)},reconnect(){this.state='Connected';this.reconnected?.()}};window.hubs.push(hub);return hub}}`,
  };
  const result = await build({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `import React,{StrictMode,useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';
      import{MessagesInboxProvider,useMessagesInbox}from'./src/components/messages/MessagesInboxProvider';import Panel from'./src/components/messages/MessagesInboxPanel';
      import Inbox from'./src/components/messages/MessagesInbox';import Thread from'./src/components/messages/MessageThreadView';import AdminThread from'./src/components/admin/messages/AdminMessageThreadView';
      import Alert from'./src/hooks/useIncomingMessageAlert';import{useAccountAccess}from'@/hooks/useAccountAccess';
      import{useConversationThread}from'./src/hooks/useConversationThread';
      import{setAccessToken}from'./src/lib/auth-token';import{setStoredAuth,clearAuthSession,getStoredAuth}from'./src/lib/auth-storage';
      import{readConversationViewing}from'./src/lib/conversation-viewing';
      const query=new URLSearchParams(location.search);window.lang=query.get('lang')||'ar';window.deferHubStart=query.has('defer-hub');document.documentElement.dir=lang==='ar'?'rtl':'ltr';window.hubs=[];window.hubCalls=[];window.navigations=[];
      window.ui={path:query.has('page')?'/profile/messages':'/discover',mounted:true,hidden:false};window.visibility='visible';Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.visibility});
      window.updateUi=patch=>{window.ui={...ui,...patch};window.dispatchEvent(new Event('ui'))};
      window.login=(id='viewer-A',role=query.get('role')||'Photographer')=>{const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,role,name:id}})};window.login();
      window.view=readConversationViewing;window.emit=payload=>window.hubs.filter(h=>h.state==='Connected').forEach(h=>h.emit('MessageReceived',{
        ...payload.message,messageId:payload.message.id,conversationId:payload.conversationId,unreadMessageCount:payload.unreadMessageCount}));
      function Workspace(){const inbox=useMessagesInbox(),account=useAccountAccess();const ui=useSyncExternalStore(f=>{window.addEventListener('ui',f);return()=>window.removeEventListener('ui',f)},()=>window.ui);
        const secondary=useConversationThread(ui.secondary??null,account.sessionKey);
        window.inbox=inbox;window.actions={open:id=>inbox.openInbox(id),close:inbox.closeInbox,select:inbox.selectConversation,navigate:p=>updateUi({path:p}),
          visible(value){window.visibility=value?'visible':'hidden';document.dispatchEvent(new Event('visibilitychange'))},login:window.login,logout:clearAuthSession,
          hide:value=>{updateUi({hidden:value});document.querySelector('[data-testid=messages-inbox-overlay]')?.toggleAttribute('hidden',value)},mount:value=>updateUi({mounted:value}),finishHub(){window.hubs.forEach(h=>h.finishStart?.())},reconnect(){window.hubs.filter(h=>h.state==='Connected').forEach(h=>h.reconnect())}};
        const props={status:inbox.threadStatus,thread:inbox.thread,error:inbox.threadError,title:'Conversation',category:'conversation',currentUserId:inbox.currentUserId,
          onRetryLoad:inbox.retryThread,onRetrySend:inbox.retrySend,onSend:inbox.sendMessage,draft:inbox.draft,onDraftChange:inbox.setDraft,composerEnabled:true,conversationId:inbox.selectedId};
        return <><output id='list-state'>{JSON.stringify({user:account.userId,rows:inbox.conversations.map(c=>({id:c.conversationId,unread:c.unreadMessageCount,preview:c.lastMessagePreview}))})}</output><Alert/>
          {ui.mounted&&<div style={{display:ui.hidden?'none':'block'}}>
            {ui.path.includes('/messages')&&<div style={{height:700,display:'flex'}}>{account.isAdmin?<AdminThread {...props}/>:<Inbox/>}</div>}
            {inbox.isOpen&&<Panel/>}
            {ui.secondary&&<div data-testid='secondary-thread' style={{position:'absolute',left:900,top:0,width:350,height:600,display:'flex'}}><Thread {...props} status={secondary.status} thread={secondary.thread} conversationId={ui.secondary}/></div>}
          </div>}</>}
      let root=createRoot(document.getElementById('root'));const render=()=>root.render(<StrictMode><MessagesInboxProvider><Workspace/></MessagesInboxProvider></StrictMode>);render();
      window.remount=()=>{root.unmount();root=createRoot(document.getElementById('root'));render()};` },
    platform: "browser", bundle: true, write: false, jsx: "automatic", loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "read-state-io", setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path: name }) => name in mocks ? { path: name, namespace: "stub" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: name }) => ({ contents: mocks[name], loader: "tsx", resolveDir: process.cwd() }));
    } }],
  }); bundle = result.outputFiles[0].text;
});

async function mount(page: Page, query = "") {
  const reads: Array<{ id: string; owner: string; aborted: boolean }> = [];
  const requests = new Map<Request, typeof reads[number]>();
  const pending: Array<() => Promise<void>> = [];
  const unread = new Map<string, number>();
  const messages = new Map<string, Array<Record<string, unknown>>>();
  let held: string | null = null, sequence = 0;
  const row = (id: string, owner: string) => ({ conversationId: id, kind: "CustomerProvider", hallId: "", hallName: "", otherParticipantId: "peer-" + id,
    otherParticipantName: "Peer " + id, lastMessagePreview: "Hello", lastMessageAt: "2026-11-27T10:00:00Z", createdAt: "2026-11-27T10:00:00Z",
    messageCount: 1, unreadMessageCount: unread.get(owner + id) ?? 1, isUnread: (unread.get(owner + id) ?? 1) > 0 });
  page.on("requestfailed", request => { const record = requests.get(request); if (record) record.aborted = true; });
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname;
    const owner = (request.headers().authorization ?? "").replace("Bearer ", "");
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) }).catch(() => undefined);
    if (p === "/read-state-test") return route.fulfill({ contentType: "text/html", body: '<html><body><div id="root"></div></body></html>' });
    if (p.startsWith("/api/v1/profile/")) return json({ userId: p.split("/").pop(), role: "Photographer", approvalStatus: "Approved", isPubliclyAvailable: true, displayName: "Peer", posts: [], offers: [] });
    if (p === "/api/v1/conversations/admin-account") return json({}, 404);
    if (p.endsWith("/unread-count")) return json({ unreadCount: p.includes("admin-account") ? 0 : ["A", "B"].reduce((sum, id) => sum + (unread.get(owner + id) ?? 1), 0) });
    if (p === "/api/v1/conversations" || p === "/api/v1/professional/conversations") {
      const items = ["A", "B"].map(id => row(id, owner));
      return json({ items, pageNumber: 1, pageSize: 100, totalCount: 2, totalPages: 1, hasNextPage: false, hasPreviousPage: false });
    }
    const match = p.match(/^\/api\/v1\/conversations\/([^/]+)\/(messages|read)$/);
    if (match) {
      const [, id, action] = match, key = owner + id;
      if (action === "read") {
        const record = { id, owner, aborted: false }; reads.push(record); requests.set(request, record);
        const reply = async () => { if (!record.aborted) unread.set(key, 0); await route.fulfill({ status: 204 }).catch(() => undefined); };
        if (held === id) { pending.push(reply); return; }
        return reply();
      }
      if (request.method() === "POST") {
        const message = { messageId: `sent-${++sequence}`, senderUserId: owner.replace(/-token$/, ""), senderName: "Self", content: request.postDataJSON().content, sentAt: new Date().toISOString() };
        messages.set(key, [...(messages.get(key) ?? []), { ...message, id: message.messageId }]); return json(message);
      }
      if (!messages.has(key)) messages.set(key, [{ id: "initial-" + id, senderUserId: "peer", senderName: "Peer", content: "Hello " + id, sentAt: "2026-11-27T10:00:00Z" }]);
      return json({ conversationId: id, hallId: "", hallName: "", messages: messages.get(key) });
    }
    throw new Error(`Unexpected API request ${request.method()} ${p}`);
  });
  await page.goto(`http://localhost:3000/read-state-test?${query}`); await page.addScriptTag({ content: bundle });
  expect(styles).toContain("container-wesal"); await page.addStyleTag({ content: styles });
  await expect.poll(() => page.evaluate("Boolean(window.actions)")).toBe(true);
  return { reads, pending, hold(id: string) { held = id; }, async release() { held = null; await Promise.all(pending.splice(0).map(reply => reply())); },
    async open(id = "A", panel = !query.includes("page")) {
      const confirmed = await page.evaluate(id => (window as unknown as { hubCalls: Array<{ method: string; args: string[] }> }).hubCalls.filter(call => call.method === "MarkConversationRead" && call.args[0] === id).length, id);
      await page.evaluate(({ id, panel }) => { const actions = (window as unknown as { actions: { open: (id: string) => void; select: (id: string) => void } }).actions;
        if (panel) actions.open(id); else actions.select(id); }, { id, panel });
      await expect.poll(() => page.evaluate("view().conversationId")).toBe(id);
      await expect.poll(() => reads.some(read => read.id === id && !read.aborted)).toBe(true);
      await expect.poll(() => page.evaluate(id => (window as unknown as { hubCalls: Array<{ method: string; args: string[] }> }).hubCalls.filter(call => call.method === "MarkConversationRead" && call.args[0] === id).length, id)).toBeGreaterThan(confirmed);
    },
    async receive(id = "A", own = false) {
      const owner = await page.evaluate("sessionStorage.getItem('wesal-access-token')") as string;
      const message = { id: `received-${++sequence}`, senderUserId: own ? owner.replace(/-token$/, "") : "peer-" + id, senderName: own ? "Self" : "Peer " + id,
        content: `Incoming ${sequence}`, sentAt: new Date(Date.now() + sequence * 1000).toISOString() };
      const key = owner + id; messages.set(key, [...(messages.get(key) ?? []), message]);
      if (!own) unread.set(key, (unread.get(key) ?? 0) + 1);
      await page.evaluate(payload => (window as unknown as { emit: (value: unknown) => void }).emit(payload), { conversationId: id, message,
        unreadMessageCount: unread.get(key) ?? 0 });
      return message;
    },
  };
}

async function unreadCount(page: Page, id: string) {
  return page.locator("#list-state").evaluate((el, id) => JSON.parse(el.textContent ?? "{}").rows.find((row: { id: string }) => row.id === id)?.unread, id);
}
const banner = (page: Page) => page.getByTestId("message-notification-banner");
const hubReads = (page: Page) => page.evaluate("hubCalls.filter(c=>c.method==='MarkConversationRead').map(c=>c.args[0])") as Promise<string[]>;

for (const role of ["EventCoordinator", "Photographer", "HallOwner", "RegisteredUser", "Admin"]) {
  test(`T01 ${role}: only the visible ready thread marks incoming messages read`, async ({ page }) => {
    const api = await mount(page, `page&role=${role}`); await api.open(); const before = api.reads.length;
    await api.receive(); await expect.poll(() => api.reads.length).toBe(before + 1);
    await expect.poll(() => unreadCount(page, "A")).toBe(0); await expect(banner(page)).toHaveCount(0);
  });
}

test("T02 closing the panel preserves reception and unread state without REST or hub reads", async ({ page }) => {
  const api = await mount(page); await api.open(); await page.evaluate("actions.close()");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  const before = api.reads.length, hubBefore = await hubReads(page);
  await api.receive(); await expect(banner(page)).toBeVisible(); await expect.poll(() => unreadCount(page, "A")).toBe(1);
  expect(api.reads).toHaveLength(before); expect(await hubReads(page)).toEqual(hubBefore);
});

test("T03/T06 hidden tabs do not read; returning to the displayed thread reconciles once", async ({ page }) => {
  const api = await mount(page); await api.open(); await page.evaluate("actions.visible(false)");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null); const before = api.reads.length;
  await api.receive(); await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(before);
  await page.evaluate("actions.visible(true)"); await expect.poll(() => api.reads.length).toBe(before + 1);
  await expect(banner(page)).toHaveCount(0); await expect.poll(() => unreadCount(page, "A")).toBe(0);
});

test("T04 other conversations remain unread and produce their own notification", async ({ page }) => {
  const api = await mount(page); await api.open(); const before = api.reads.length;
  await api.receive("B"); await expect(banner(page)).toContainText("Peer B");
  await expect.poll(() => unreadCount(page, "B")).toBeGreaterThan(0); expect(api.reads).toHaveLength(before);
});

test("T05 switching A to B never reads new messages in A", async ({ page }) => {
  const api = await mount(page); await api.open(); await api.open("B"); const before = api.reads.length;
  await api.receive("A"); await expect(banner(page)).toContainText("Peer A"); expect(api.reads).toHaveLength(before);
  await expect.poll(() => unreadCount(page, "A")).toBe(1);
});

test("T07 becoming visible with the panel closed does not read a selected conversation", async ({ page }) => {
  const api = await mount(page); await api.open(); await page.evaluate("actions.visible(false);actions.close()");
  const before = api.reads.length; await api.receive(); await page.evaluate("actions.visible(true)");
  await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(before);
  expect(await page.evaluate("view().conversationId")).toBe(null);
});

test("T08 navigating away removes the dedicated page from active viewing", async ({ page }) => {
  const api = await mount(page, "page"); await api.open(); await page.evaluate("actions.navigate('/halls')");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null); const before = api.reads.length;
  await api.receive(); await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(before);
});

test("T09 mobile back-to-list and responsive hidden threads cannot read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 }); const api = await mount(page); await api.open();
  await page.getByRole("button", { name: ar["messages.backToInbox"], exact: true }).click();
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null); const before = api.reads.length;
  await api.receive(); await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(before);
  await api.open(); await page.evaluate("actions.hide(true)"); await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  const after = api.reads.length; await api.receive(); await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(after);
});

for (const transition of ["actions.logout()", "actions.login('viewer-B')", "actions.logout();actions.login('viewer-A')"]) {
  test(`T10 obsolete viewing is invalidated by ${transition}`, async ({ page }) => {
    const api = await mount(page); await api.open(); await page.evaluate(transition);
    await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
    expect(await page.locator("#list-state").textContent()).not.toContain('"unread":0');
  });
}

test("T11 self echoes do not notify or increment unread while sending still works", async ({ page }) => {
  const api = await mount(page); await api.open(); await page.locator("textarea").fill("My message");
  await page.getByRole("button", { name: ar["messages.send"], exact: true }).click();
  await expect(page.getByTestId("message-thread-body")).toContainText("My message");
  await api.receive("A", true); await expect(banner(page)).toHaveCount(0); await expect.poll(() => unreadCount(page, "A")).toBe(0);
});

test("T12 reconnect while closed restores reception without restoring read presence", async ({ page }) => {
  const api = await mount(page); await api.open(); await page.evaluate("actions.close()");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null); const before = api.reads.length;
  const callCount = await page.evaluate("hubCalls.length") as number; await page.evaluate("actions.reconnect()"); await api.receive();
  await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(before);
  expect(await page.evaluate(`hubCalls.slice(${callCount}).some(c=>c.method==='SetConversationOpen'&&c.args[1]===true)`)).toBe(false);
});

test("T13 two mounted surfaces have one read owner; hiding both revokes it", async ({ page }) => {
  const api = await mount(page, "page"); await api.open(); await api.open("A", true);
  const before = api.reads.length; await api.receive(); await expect.poll(() => api.reads.length).toBe(before + 1);
  await page.evaluate("actions.hide(true)"); await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  const after = api.reads.length; await api.receive(); await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(after);
});

test("T14 unmount/remount and StrictMode do not retain stale views or duplicate reads", async ({ page }) => {
  const api = await mount(page); await api.open(); expect(api.reads.filter(read => !read.aborted)).toHaveLength(1);
  await page.evaluate("actions.mount(false)"); await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  const before = api.reads.length; await api.receive(); await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(before);
  await page.evaluate("actions.mount(true)"); await expect.poll(() => api.reads.length).toBe(before + 1);
  await page.evaluate("remount()"); await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  await api.open(); const after = api.reads.length; await api.receive(); await expect.poll(() => api.reads.length).toBe(after + 1);
});

test("T15 changing conversation aborts its pending read and prevents late hub operations", async ({ page }) => {
  const api = await mount(page); await api.open(); api.hold("A"); await api.receive("A");
  await expect.poll(() => api.pending.length).toBe(1); const before = (await hubReads(page)).filter(id => id === "A").length;
  await api.open("B"); await expect.poll(() => api.reads.some(read => read.id === "A" && read.aborted)).toBe(true);
  await api.release(); expect((await hubReads(page)).filter(id => id === "A")).toHaveLength(before);
  expect(await page.evaluate("view().conversationId")).toBe("B");
});

test("a pending read cannot finish under a new authenticated account", async ({ page }) => {
  const api = await mount(page); await api.open(); api.hold("A"); await api.receive(); await expect.poll(() => api.pending.length).toBe(1);
  const before = await hubReads(page); await page.evaluate("actions.login('viewer-B')");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null); await api.release();
  expect(await hubReads(page)).toEqual(before);
});

test("a visible header/composer is insufficient when the message area is hidden", async ({ page }) => {
  const api = await mount(page); await api.open();
  await page.getByTestId("message-thread-body").locator("..").evaluate(element => { (element as HTMLElement).style.display = "none"; });
  await expect.poll(() => page.evaluate("view().conversationId")).toBe(null); const before = api.reads.length;
  await api.receive(); await expect(banner(page)).toBeVisible(); expect(api.reads).toHaveLength(before);
  await expect(page.locator('[data-conversation-id="A"]')).toHaveAttribute("data-unread", "true");
});

test("a queued SignalR read cannot run after its surface closes during connection startup", async ({ page }) => {
  const api = await mount(page, "defer-hub"); await page.evaluate("actions.open('A')");
  await expect.poll(() => api.reads.some(read => read.id === "A")).toBe(true);
  await page.evaluate("actions.close()"); await expect.poll(() => page.evaluate("view().conversationId")).toBe(null);
  await page.evaluate("actions.finishHub()"); await api.receive(); await expect(banner(page)).toBeVisible();
  expect(await hubReads(page)).toEqual([]);
  expect(await page.evaluate("hubCalls.some(c=>c.method==='SetConversationOpen'&&c.args[1]===true)")).toBe(false);
});

test("a page displaying B cannot read it while floating conversation A owns viewing", async ({ page }) => {
  const api = await mount(page); await api.open("A"); const before = api.reads.length;
  await page.evaluate("updateUi({secondary:'B'})");
  await expect(page.getByTestId("message-thread")).toHaveCount(2);
  await expect(page.getByTestId("secondary-thread").getByTestId("message-thread-body")).toContainText("Hello B");
  await api.receive("B"); await expect(banner(page)).toContainText("Peer B"); expect(api.reads).toHaveLength(before);
  expect(await page.evaluate("view().conversationId")).toBe("A");
  await page.evaluate("actions.close()"); await expect.poll(() => page.evaluate("view().conversationId")).toBe("B");
  await expect.poll(() => api.reads.filter(read => read.id === "B" && !read.aborted).length).toBe(1);
});
