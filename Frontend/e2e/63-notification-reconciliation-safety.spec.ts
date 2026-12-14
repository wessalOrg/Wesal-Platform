/**
 * NOTIF-FIX-01A — proves hub/REST reconciliation cannot silently drop unrelated
 * temporary notifications. Uses production notification modules via controlled HTTP.
 */
import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";

let bundle: string;

test.beforeAll(async () => {
  const mocks: Record<string, string> = {
    "next/navigation": "export const useRouter=()=>({push:href=>window.opened.push(href)});",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/hooks/useUserIdentity": `import{useSyncExternalStore}from'react';import{readNotificationAccount,subscribeNotificationAccount}from'@/lib/notification-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useUserIdentity(){const account=useSyncExternalStore(subscribeNotificationAccount,readNotificationAccount);return{authenticated:!!account,isAdmin:getStoredAuth()?.user?.role==='Admin',isHallOwner:getStoredAuth()?.user?.role==='HallOwner'}}`,
    "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang);`,
    "@/lib/api": `import{getStoredAuth}from'@/lib/auth-storage';import{ApiError}from'@/lib/api-error';export const apiOrigin=()=>location.origin;
      export default{get(path,config={}){const owner=getStoredAuth()?.user?.id;const call={path,params:config.params,owner};window.requests.push(call);
        let data;if(path.endsWith('/unread-count'))data=window.rows.filter(x=>!x.isRead).length;else{const pageNumber=config.params.page,pageSize=config.params.pageSize,totalCount=window.rows.length,totalPages=Math.ceil(totalCount/pageSize)||1;
          const items=window.rows.slice((pageNumber-1)*pageSize,pageNumber*pageSize).map(x=>({...x}));
          data={items,pageNumber,pageSize,totalCount,totalPages,hasNextPage:pageNumber<totalPages,hasPreviousPage:pageNumber>1}}
        return new Promise((resolve,reject)=>{call.resolve=()=>resolve({data});call.reject=()=>reject(new ApiError('Failure',500));
          config.signal?.addEventListener('abort',()=>{call.aborted=true;if(!window.ignoreAbort)call.reject()});
          if(!(window.deferred&&path==='/notifications')&&!(window.holdUnread&&path.endsWith('/unread-count'))){if(window.fail&&path==='/notifications')call.reject();else call.resolve()}})},
        put(path){const call={path,owner:getStoredAuth()?.user?.id};window.writes.push(call);return new Promise(resolve=>{call.resolve=()=>{if(path.endsWith('/read-all'))window.rows.forEach(x=>x.isRead=true);else{const id=path.split('/').at(-2),row=window.rows.find(x=>x.id===id);if(row)row.isRead=true;}resolve({data:{updatedCount:1}})};if(!window.holdWrite)call.resolve()})}};`,
  };

  bundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';
    import Feed from'./src/components/notifications/NotificationsFeed';import{useNotifications}from'./src/hooks/useNotifications';
    import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';
    import{applyServerNotification}from'./src/services/platform-notification-realtime';
    import{pushPlatformNotification,listPlatformNotifications,readPlatformNotificationsSnapshot}from'./src/lib/platform-notifications-store';
    import{platformNotificationDedupeKey}from'./src/lib/platform-notification-mapper';
    window.requests=[];window.writes=[];window.opened=[];window.lang='en';window.toasts=[];
    window.addEventListener('wesal-platform-notification-toast',e=>window.toasts.push(e.detail?.item));
    window.id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
    window.make=(n,createdAt,extra={})=>({id:id(n),type:extra.type||'BookingRequestSentToRequester',title:extra.title||('Notification '+n),body:extra.body||('Body '+n),createdAt:createdAt||new Date(Date.UTC(2020,0,1,0,0,-n)).toISOString(),isRead:false,readAt:null,actionTarget:'MyBookings',targetId:extra.targetId||id(999)});
    window.rows=Array.from({length:window.seedTotal??40},(_,i)=>make(i+1));
    window.actions={
      login(userId,role='RegisteredUser',version=''){const token='account-'+userId+version;setAccessToken(token);setStoredAuth({token,user:{id:userId,role}})},
      logout:clearAuthSession,
      // Persist+dispatch twin for hub event A.
      incomingPersisted(n=9999){const row={...make(n,new Date().toISOString()),type:'BookingCancelledForRequester',title:'Notification '+n,body:'Body '+n};rows.unshift(row);applyServerNotification({kind:row.type,title:row.title,body:row.body,targetId:row.targetId,actionTarget:row.actionTarget})},
      // SignalR-only hub event (no REST row).
      incomingSignalROnly(title='SignalR-only A',body='Transient body A'){applyServerNotification({kind:'BookingCancelledForRequester',title,body,targetId:id(888),actionTarget:'MyBookings'})},
      // Unrelated persisted REST notification B (no hub).
      persistUnrelated(n=8888){rows.unshift({...make(n,new Date().toISOString()),type:'BookingRequestSentToRequester',title:'Unrelated '+n,body:'Other body '+n})},
      // Client-only local feed row that must survive unrelated REST GUIDs.
      pushLocalClient(title='Local client keep'){return pushPlatformNotification({type:'welcome',audience:'seeker',title,body:'Keep me',toast:false})},
      refreshHead(){document.dispatchEvent(new Event('visibilitychange'))},
      dedupeKey:platformNotificationDedupeKey,
      listLocal:()=>listPlatformNotifications(),
      snapshot:()=>readPlatformNotificationsSnapshot(),
    };
    actions.login('A');
    function Probe(){const h=useNotifications();window.currentNotifications=h;return <output data-testid="state">{JSON.stringify({user:h.account?.userId,ids:h.items.map(x=>x.id),unread:h.unreadCount,total:h.totalCount})}</output>}
    function App(){const[shown,setShown]=useState(true);window.toggle=()=>setShown(v=>!v);return <div>{shown&&<><Probe/><Feed/></>}</div>}
    createRoot(document.getElementById('root')).render(<App/>);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "notification-api",
          setup(b) {
            b.onResolve({ filter: /.*/ }, ({ path: p }) =>
              p in mocks ? { path: p, namespace: "mock" } : undefined,
            );
            b.onLoad({ filter: /.*/, namespace: "mock" }, ({ path: p }) => ({
              contents: mocks[p],
              resolveDir: process.cwd(),
              loader: "tsx",
            }));
          },
        },
      ],
    })
  ).outputFiles[0].text;
});

async function mount(page: Page, total = 40) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({ contentType: "text/html", body: '<html><div id="root"></div></html>' })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/notifications");
  await page.evaluate((seedTotal) => Object.assign(window, { seedTotal }), total);
  await page.addScriptTag({ content: bundle });
  await expect
    .poll(() =>
      page.evaluate(
        "requests.some(call => call.path === '/notifications' && call.params?.page === 1)",
      ),
    )
    .toBe(true);
}

const feed = (page: Page) => page.getByTestId("platform-notifications-feed");
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const itemIds = (page: Page) =>
  page.evaluate("currentNotifications.items.map(x => x.id)") as Promise<string[]>;

test.describe("NOTIF-FIX-01A reconciliation safety", () => {
  test("A — persisted twin of a hub event appears once without fabricated feed identity", async ({
    page,
  }) => {
    await mount(page, 40);
    await expect(feed(page).locator("li")).toHaveCount(40);
    await page.evaluate("actions.incomingPersisted(9999)");
    await expect(page.getByTestId(`platform-notification-${id(9999)}`)).toHaveCount(1);
    await expect(feed(page).locator("li")).toHaveCount(41);
    const ids = await itemIds(page);
    expect(ids.filter((value) => value === id(9999))).toHaveLength(1);
    expect(ids.every((value) => !value.startsWith("notify-"))).toBe(true);
  });

  test("B — unrelated persisted GUID must not erase a distinct local client notification", async ({
    page,
  }) => {
    await mount(page, 20);
    const localId = await page.evaluate(() => {
      const item = window.actions.pushLocalClient("Keep local A");
      return item?.id ?? null;
    });
    expect(localId).toBeTruthy();
    expect(String(localId).startsWith("notify-")).toBe(true);
    await expect(feed(page)).toContainText("Keep local A");
    await page.evaluate("actions.persistUnrelated(8888);actions.refreshHead()");
    await expect(page.getByTestId(`platform-notification-${id(8888)}`)).toHaveCount(1);
    await expect(feed(page)).toContainText("Keep local A");
    const ids = await itemIds(page);
    expect(ids).toContain(localId);
    expect(ids).toContain(id(8888));
  });

  test("C — SignalR-only hub preview is toast-only; unrelated REST row does not invent a twin", async ({
    page,
  }) => {
    await mount(page, 20);
    await page.evaluate("actions.incomingSignalROnly('SignalR-only A','Body A')");
    await expect
      .poll(() => page.evaluate("window.toasts.some(t => t && t.title === 'SignalR-only A')"))
      .toBe(true);
    // No fabricated feed identity for the SignalR-only event.
    expect(await page.evaluate("currentNotifications.items.some(x => x.title === 'SignalR-only A')")).toBe(
      false,
    );
    await page.evaluate("actions.persistUnrelated(7777);actions.refreshHead()");
    await expect(page.getByTestId(`platform-notification-${id(7777)}`)).toHaveCount(1);
    expect(await page.evaluate("currentNotifications.items.some(x => x.title === 'SignalR-only A')")).toBe(
      false,
    );
    expect(
      await page.evaluate(
        "currentNotifications.items.filter(x => String(x.id).startsWith('notify-')).length",
      ),
    ).toBe(0);
  });

  test("D — SignalR-only lifecycle stays toast-only while unrelated persisted rows refresh", async ({
    page,
  }) => {
    await mount(page, 10);
    await page.evaluate("actions.incomingSignalROnly('Dispatch-only notice','No inbox row')");
    await expect.poll(() => page.evaluate("window.toasts.length")).toBeGreaterThan(0);
    const before = await itemIds(page);
    await page.evaluate("actions.persistUnrelated(7001);actions.persistUnrelated(7002);actions.refreshHead()");
    await expect(page.getByTestId(`platform-notification-${id(7001)}`)).toHaveCount(1);
    await expect(page.getByTestId(`platform-notification-${id(7002)}`)).toHaveCount(1);
    const after = await itemIds(page);
    expect(after).toEqual(expect.arrayContaining([...before.filter((x) => !x.startsWith("notify-")), id(7001), id(7002)]));
    expect(after.every((value) => value !== "Dispatch-only notice")).toBe(true);
  });

  test("E — identical content with distinct persisted IDs is preserved", async ({ page }) => {
    await mount(page, 5);
    await page.evaluate(() => {
      const stamp = new Date().toISOString();
      window.rows.unshift(
        window.make(5001, stamp, {
          title: "Same title",
          body: "Same body",
          targetId: window.id(42),
        }),
        window.make(5002, stamp, {
          title: "Same title",
          body: "Same body",
          targetId: window.id(42),
        }),
      );
    });
    await page.evaluate("actions.refreshHead()");
    await expect(page.getByTestId(`platform-notification-${id(5001)}`)).toHaveCount(1);
    await expect(page.getByTestId(`platform-notification-${id(5002)}`)).toHaveCount(1);
    const ids = await itemIds(page);
    expect(ids).toEqual(expect.arrayContaining([id(5001), id(5002)]));
    const keys = (await page.evaluate(
      "currentNotifications.items.filter(x=>x.id===id(5001)||x.id===id(5002)).map(actions.dedupeKey)",
    )) as string[];
    expect(new Set(keys).size).toBe(2);
    expect(keys).toEqual(expect.arrayContaining([id(5001), id(5002)]));
  });

  test("F — pagination + visibility retain authoritative counts without duplicates", async ({
    page,
  }) => {
    await mount(page, 85);
    await expect(feed(page).locator("li")).toHaveCount(40);
    await page.getByTestId("notifications-load-more").click();
    await expect(feed(page).locator("li")).toHaveCount(80);
    await page.evaluate("actions.incomingPersisted(9999);actions.refreshHead()");
    await expect(page.getByTestId(`platform-notification-${id(9999)}`)).toHaveCount(1);
    await expect(feed(page).locator("li")).toHaveCount(81);
    await expect.poll(() => page.evaluate("currentNotifications.totalCount")).toBe(86);
    await expect.poll(() => page.evaluate("currentNotifications.unreadCount")).toBe(86);
  });

  test("G — delayed REST/hub work cannot leak into another account", async ({ page }) => {
    await mount(page, 20);
    await page.evaluate(
      "window.deferred=true;window.ignoreAbort=true;currentNotifications.loadMore();actions.incomingPersisted(9999)",
    );
    await page.evaluate("actions.login('B')");
    await page.evaluate(
      "requests.filter(x=>x.owner==='A').forEach(x=>x.resolve && x.resolve())",
    );
    await expect.poll(() => page.evaluate("currentNotifications.account?.userId || null")).toBe(
      "B",
    );
    await expect(page.getByTestId(`platform-notification-${id(9999)}`)).toHaveCount(0);
    expect(await page.evaluate("currentNotifications.items.some(x => x.id === id(9999))")).toBe(
      false,
    );
  });
});
