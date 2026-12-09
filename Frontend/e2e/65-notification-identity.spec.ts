import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import type { PlatformNotificationType } from "../src/types/platform-notification";

let bundle: string;
test.beforeAll(async () => {
  const mocks: Record<string, string> = {
    "next/navigation": "export const useRouter=()=>({push:path=>window.paths.push(path)});",
    "@/i18n": "export const t=key=>key;export const useT=()=>t;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/hooks/useUserIdentity": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useUserIdentity(){useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount);const role=getStoredAuth()?.user?.role;return{role,isAdmin:role==='Admin',isHallOwner:role==='HallOwner'}}`,
    "@microsoft/signalr": `export class HubConnectionBuilder{withUrl(){return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){const h={};const hub={on(n,f){h[n]=f},onreconnected(f){this.reconnect=f},start(){return Promise.resolve()},stop(){return Promise.resolve()},invoke(){return Promise.resolve()},emit(p){h.NotificationReceived?.(p)}};window.hubs.push(hub);return hub}}`,
    "@/lib/api": `import{getAccessToken}from'@/lib/auth-token';export const apiOrigin=()=>location.origin;
      export default{get(path,c={}){const call={path,token:getAccessToken(),params:c.params,signal:c.signal};window.requests.push(call);
        const rows=window.rows[getAccessToken()]??[];const page=c.params?.page??1,size=c.params?.pageSize??40;
        const data=path.endsWith('unread-count')?rows.filter(r=>!r.isRead).length:{items:rows.slice((page-1)*size,page*size),pageNumber:page,pageSize:size,totalCount:rows.length,totalPages:Math.ceil(rows.length/size),hasPreviousPage:page>1,hasNextPage:page*size<rows.length};
        return window.hold&&path==='/notifications'?new Promise(resolve=>window.pending.push(()=>resolve({data}))):Promise.resolve({data})},
        put(path){window.requests.push({path,token:getAccessToken(),method:'PUT'});for(const row of window.rows[getAccessToken()]??[])if(path.includes(row.id)||path.endsWith('read-all'))row.isRead=true;return Promise.resolve({data:undefined})}};`,
  };
  bundle = (await build({ stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `import React,{useEffect,useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';
    import{useNotifications}from'./src/hooks/useNotifications';import*as store from'./src/lib/platform-notifications-store';
    import{applyServerNotification,subscribePlatformNotificationRealtime}from'./src/services/platform-notification-realtime';
    import{currentNotificationRequests}from'./src/lib/notification-requests';import{readNotificationAccount}from'./src/lib/notification-account';
    import{setAccessToken}from'./src/lib/auth-token';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';
    window.rows={};window.requests=[];window.hubs=[];window.paths=[];window.pending=[];window.toasts=[];window.store=store;
    window.addEventListener(store.PLATFORM_NOTIFICATION_TOAST,e=>window.toasts.push(e.detail.item));
    window.login=(id='A',role='RegisteredUser')=>{setAccessToken(id+'-token');setStoredAuth({token:id+'-token',user:{id,role}})};window.logout=clearAuthSession;
    window.capture=readNotificationAccount;window.applyEvent=applyServerNotification;window.refresh=()=>currentNotificationRequests(readNotificationAccount())?.refreshList(true);
    function Probe(){const n=useNotifications();window.feed=n;useEffect(()=>n.account?subscribePlatformNotificationRealtime():undefined,[n.account]);
      return <output id='state'>{JSON.stringify({user:n.account?.userId,ids:n.items.map(i=>i.id),unread:n.unreadCount,loading:n.loading})}</output>}
    login();const root=createRoot(document.getElementById('root'));root.render(<Probe/>);window.destroy=()=>root.unmount();` },
    bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_DEMO_MODE": '"false"',
      "process.env.NEXT_PUBLIC_NOTIFICATIONS_HUB_URL": '""' },
    plugins: [{ name: "notification-identity-io", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "stub" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: mocks[path], loader: "tsx", resolveDir: process.cwd() }));
    } }],
  })).outputFiles[0].text;
});

async function mount(page: Page) {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' }));
  await page.goto("http://localhost:3000/notification-identity-test"); await page.addScriptTag({ content: bundle });
  await expect.poll(() => errors.length ? errors.join(";") : page.evaluate("feed.loading")).toBe(false);
}
const ids = (page: Page) => page.evaluate("feed.items.map(i=>i.id)") as Promise<string[]>;
async function push(page: Page, id?: string, type: PlatformNotificationType = "new_message", conversation = "X") {
  return page.evaluate(({ id, type, conversation }) => {
    const w = window as unknown as { store: { pushPlatformNotification: (input: unknown) => unknown } };
    return w.store.pushPlatformNotification({ id, type, audience: "seeker", title: "Same sender", body: "Same preview",
      metadata: { conversation_id: conversation, hall_id: "same-hall", booking_id: "same-booking", post_id: "same-post", offer_id: "same-offer" }, toast: true });
  }, { id, type, conversation });
}

test("T19/T20/T21/T22 stable IDs, not conversation, sender or text, establish identity", async ({ page }) => {
  await mount(page); await push(page, "notify-N1"); await push(page, "notify-N1"); await push(page, "notify-N2"); await push(page, "notify-N3", "new_message", "Y");
  expect((await ids(page)).sort()).toEqual(["notify-N1", "notify-N2", "notify-N3"]);
  expect(await page.evaluate("toasts.length")).toBe(3);
});

for (const type of ["booking_accepted", "booking_submitted", "account_approved", "account_rejected", "publishing_restricted", "post_comment", "offer_published", "subscription"] satisfies PlatformNotificationType[]) {
  test(`T25/T26/T27 independent ${type} notifications for the same entity remain independent`, async ({ page }) => {
    await mount(page); await push(page, undefined, type); await push(page, undefined, type);
    expect(await ids(page)).toHaveLength(2); expect(await page.evaluate("toasts.length")).toBe(2);
  });
}

test("T23/T31 known notification identity reconciles REST, duplicate preserves read state", async ({ page }) => {
  await mount(page); const id = "11111111-1111-1111-1111-111111111111";
  await push(page, id); await page.evaluate(`rows['A-token']=[{id:'${id}',type:'NewMessage',conversationId:'X',title:'REST',body:'Body',createdAt:'2030-01-01T00:00:00Z',isRead:false}];refresh()`);
  await expect.poll(() => ids(page)).toEqual([id]);
  await page.evaluate("feed.markRead(feed.items[0].id)");
  await expect.poll(() => page.evaluate("feed.items[0].is_read")).toBe(true);
  expect(await push(page, id)).toBe(null);
  expect(await page.evaluate("feed.items[0].is_read")).toBe(true);
  expect(await page.evaluate("requests.filter(r=>r.method==='PUT').length")).toBe(1);
});

test("T24 distinct REST IDs never remove independent realtime entries for the same target", async ({ page }) => {
  await mount(page); await push(page, "notify-local");
  await page.evaluate("rows['A-token']=[{id:'server-N',type:'NewMessage',conversationId:'X',title:'Same sender',body:'Same preview',createdAt:'2030-01-01T00:00:00Z',isRead:false}];refresh()");
  await expect.poll(() => ids(page)).toContain("server-N");
  expect(await ids(page)).toContain("notify-local");
});

test("T28 incomplete identity remains independent; unsupported events do not crash", async ({ page }) => {
  await mount(page);
  const result = await page.evaluate("(()=>{applyEvent(null);applyEvent({kind:'UNSUPPORTED'});const a=store.pushPlatformNotification({type:'new_message',audience:'seeker',metadata:{},toast:false}),b=store.pushPlatformNotification({type:'new_message',audience:'seeker',metadata:{},toast:false});return[a.id,b.id]})()");
  expect(new Set(result).size).toBe(2); expect(await ids(page)).toHaveLength(2);
});

test("T29 stale notification processing after account switch cannot write the new account", async ({ page }) => {
  await mount(page); await push(page, "notify-A");
  await page.evaluate("window.oldAccount=capture();window.oldHub=hubs.at(-1);login('B')");
  await expect.poll(() => page.evaluate("feed.account.userId")).toBe("B");
  await page.evaluate("applyEvent({kind:'NewMessage',conversationId:'old',title:'Old'},oldAccount);oldHub.emit({kind:'NewMessage',conversationId:'old',title:'Old'})");
  expect(await ids(page)).toEqual([]); await push(page, "notify-B");
  await page.evaluate("login('A')"); await expect.poll(() => ids(page)).toEqual(["notify-A"]);
  await page.evaluate("logout()"); await expect.poll(() => ids(page)).toEqual([]);
});

test("T30 durable event-request replay obtains REST IDs; generic id-less replay remains ambiguous", async ({ page }) => {
  await mount(page);
  await page.evaluate("rows['P-token']=[{id:'durable-E',type:'EVENT_REQUEST_PHOTOGRAPHY',title:'New event request',body:'A seeker requests photography',conversationId:'11111111-1111-1111-1111-111111111111',createdAt:'2030-01-01T00:00:00Z',isRead:false}];login('P','Photographer')");
  await expect.poll(() => page.evaluate("feed.account.userId")).toBe("P");
  await page.evaluate("hubs.at(-1).emit({kind:'EVENT_REQUEST_PHOTOGRAPHY',conversationId:'C'});hubs.at(-1).emit({kind:'EVENT_REQUEST_PHOTOGRAPHY',conversationId:'C'})");
  await expect.poll(() => ids(page)).toEqual(["durable-E"]);
  // NotificationReceived has neither notification nor message ID. Both are retained,
  // not incorrectly collapsed on text/entity/time; exact reconciliation is backend-blocked.
  await page.evaluate("hubs.at(-1).emit({kind:'NewMessage',conversationId:'C',body:'Same'});hubs.at(-1).emit({kind:'NewMessage',conversationId:'C',body:'Same'})");
  await expect.poll(() => ids(page)).toHaveLength(3);
});

test("T34 notification navigation and unread marking retain the conversation context", async ({ page }) => {
  await mount(page); await push(page, "notify-open", "new_message", "correct-conversation");
  await page.evaluate("feed.openNotification(feed.items[0])");
  expect(await page.evaluate("paths[0]")).toContain("correct-conversation");
  expect(await page.evaluate("feed.items[0].is_read")).toBe(true);
});

test("paginated REST duplicates are merged by ID and delayed old-account pages are ignored", async ({ page }) => {
  await mount(page);
  await page.evaluate("rows['A-token']=Array.from({length:42},(_,i)=>({id:'row-'+i,type:'NewMessage',conversationId:'X',body:'Same',createdAt:'2030-01-01T00:00:00Z',isRead:false}));refresh()");
  await expect.poll(() => ids(page)).toHaveLength(40); await page.evaluate("feed.loadMore()");
  await expect.poll(() => ids(page)).toHaveLength(42); expect(new Set(await ids(page)).size).toBe(42);
  await page.evaluate("hold=true;void refresh()"); await expect.poll(() => page.evaluate("pending.length")).toBe(1);
  await page.evaluate("hold=false;login('B');pending[0]()"); await expect.poll(() => ids(page)).toEqual([]);
});
