import { expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

let bundle: string;
let styles = "";
export async function buildNotificationRecoveryHarness() {
  const chunks = path.resolve(".next/static/chunks");
  if (fs.existsSync(chunks)) styles = fs.readdirSync(chunks).filter(f => f.endsWith(".css"))
    .map(f => fs.readFileSync(path.join(chunks, f), "utf8")).filter(css => css.includes(".container-wesal")).join("\n");
  const mocks: Record<string, string> = {
    "next/navigation": "export const useRouter=()=>({push:href=>window.opened.push(href)});",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/hooks/useUserIdentity": `import{useSyncExternalStore}from'react';import{readNotificationAccount,subscribeNotificationAccount}from'@/lib/notification-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useUserIdentity(){const account=useSyncExternalStore(subscribeNotificationAccount,readNotificationAccount);return{authenticated:!!account,isAdmin:getStoredAuth()?.user?.role==='Admin',isHallOwner:getStoredAuth()?.user?.role==='HallOwner'}}`,
    "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang);`,
    "@/lib/api": `import{getStoredAuth}from'@/lib/auth-storage';import{ApiError}from'@/lib/api-error';export const apiOrigin=()=>location.origin;
      export default{get(path,config={}){const owner=getStoredAuth()?.user?.id;const call={path,params:config.params,owner};window.requests.push(call);
        let data;if(path.endsWith('/unread-count'))data=window.rows.filter(x=>!x.isRead).length;else{const pageNumber=config.params.page,pageSize=config.params.pageSize,totalCount=window.rows.length,totalPages=Math.ceil(totalCount/pageSize);
          const items=window.rows.slice((pageNumber-1)*pageSize,pageNumber*pageSize).map(x=>({...x}));if(window.overlap&&pageNumber>1)items.unshift({...window.rows[(pageNumber-1)*pageSize-1]});
          data={items,pageNumber,pageSize,totalCount,totalPages,hasNextPage:pageNumber<totalPages,hasPreviousPage:pageNumber>1};if(window.missingMetadata)delete data.totalCount;}
        return new Promise((resolve,reject)=>{call.resolve=()=>resolve({data});call.reject=()=>reject(new ApiError('Failure',500));
          config.signal?.addEventListener('abort',()=>{call.aborted=true;if(!window.ignoreAbort)call.reject()});
          if(!(window.deferred&&path==='/notifications')&&!(window.holdUnread&&path.endsWith('/unread-count'))){if(window.fail&&path==='/notifications')call.reject();else call.resolve()}})},
        put(path){const ownedRows=window.rows;const call={path,owner:getStoredAuth()?.user?.id};window.writes.push(call);return new Promise((resolve,reject)=>{call.reject=(status=500)=>reject(new ApiError('Failure',status));call.apply=()=>{if(call.applied)return;call.applied=true;if(path.endsWith('/read-all'))ownedRows.forEach(x=>x.isRead=true);else{const id=path.split('/').at(-2),row=ownedRows.find(x=>x.id===id);if(row)row.isRead=true;}sessionStorage.setItem('test-server-notifications:'+call.owner,JSON.stringify(ownedRows))};call.resolve=()=>{call.apply();resolve({data:{updatedCount:1}})};if(!window.holdWrite){if(window.failWrite)call.reject(window.failWrite);else call.resolve()}})}};`,
  };
  bundle = (await build({ stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';
    import Host from'./src/components/notifications/NotificationToastHost';import Feed from'./src/components/notifications/NotificationsFeed';import{useNotifications}from'./src/hooks/useNotifications';
    import{currentNotificationRequests}from'./src/lib/notification-requests';import{readNotificationAccount}from'./src/lib/notification-account';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';
    import{applyServerNotification}from'./src/services/platform-notification-realtime';import*as store from'./src/lib/platform-notifications-store';
    window.notificationStore=store;window.entry=()=>currentNotificationRequests(readNotificationAccount());window.requests=[];window.writes=[];window.opened=[];window.lang=window.seedLang||'en';
    window.id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
    window.kind=window.seedRole==='Admin'?'HallSubmittedForAdmin':window.seedRole==='HallOwner'?'BookingRequestCreatedForOwner':'BookingRequestSentToRequester';
    window.make=(n,createdAt)=>({id:id(n),type:kind,title:'Notification '+n,body:'Body '+n,createdAt:createdAt||new Date(Date.UTC(2020,0,1,0,0,-n)).toISOString(),isRead:false,readAt:null,actionTarget:kind==='HallSubmittedForAdmin'?'AdminHallRequests':kind==='BookingRequestCreatedForOwner'?'BookingRequestDetails':'MyBookings',targetId:id(999)});
    window.rows=JSON.parse(sessionStorage.getItem('test-server-notifications:A')||'null')||Array.from({length:window.seedTotal??85},(_,i)=>make(i+1));
    window.actions={login(id,role=window.seedRole||'RegisteredUser',version=''){const token='account-'+id+version;setAccessToken(token);setStoredAuth({token,user:{id,role}})},logout:clearAuthSession,
      refreshSession(){actions.login('A',window.seedRole||'RegisteredUser','-renewed')},
      language(lang){window.lang=lang;localStorage.setItem('wesal_ui_lang',lang);document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';window.dispatchEvent(new Event('language'))},
      incoming(occurredAt){const row={...make(9999,new Date().toISOString()),type:'BookingCancelledForRequester'};rows.unshift(row);applyServerNotification({kind:row.type,title:row.title,body:row.body,targetId:row.targetId,actionTarget:row.actionTarget,occurredAt})}};
    actions.login('A');actions.language(lang);
    function Probe(){const h=useNotifications();window.currentNotifications=h;return <><output data-testid="state">{JSON.stringify({user:h.account?.userId,ids:h.items.map(x=>x.id),unread:h.unreadCount,total:h.totalCount,hasMore:h.hasMore})}</output><button onClick={()=>h.markRead(id(60))}>Read older</button><button onClick={h.markAllRead}>Read all</button></>}
    function App(){const[shown,setShown]=useState(true);window.toggle=()=>setShown(v=>!v);return <div className="mx-auto max-w-2xl p-4">{shown&&<><Probe/><Feed/><Host/></>}</div>}
    createRoot(document.getElementById('root')).render(<App/>);` },
    bundle: true, write: false, platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "notification-api", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "mock" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "mock" }, ({ path }) => ({ contents: mocks[path], resolveDir: process.cwd(), loader: "tsx" }));
    } }],
  })).outputFiles[0].text;
}
export async function mount(page: Page, options: { total?: number; lang?: string; role?: string; deferred?: boolean; styled?: boolean } = {}) {
  await page.route("**/*", route => route.request().resourceType() === "document"
    ? route.fulfill({ contentType: "text/html", body: '<html><div id="root"></div></html>' }) : route.abort());
  await page.goto("http://localhost:3000/notifications");
  await page.evaluate(opts => Object.assign(window, { seedTotal: opts.total ?? 85, seedLang: opts.lang ?? "en", seedRole: opts.role ?? "RegisteredUser", deferred: opts.deferred ?? false }), options);
  if (options.styled) { expect(styles).toContain("container-wesal"); await page.addStyleTag({ content: styles }); }
  await page.addScriptTag({ content: bundle });
  // Script installation does not flush React effects or register the deferred API call.
  await expect.poll(() => page.evaluate("requests.some(call => call.path === '/notifications' && call.params?.page === 1)")).toBe(true);
}
export const feed = (page: Page) => page.getByTestId("platform-notifications-feed");
export const more = (page: Page) => page.getByTestId("notifications-load-more");
export const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;


export async function hydrateAfterReload(page: Page) {
  await page.addScriptTag({ content: bundle });
  await expect.poll(() => page.evaluate("requests.some(call => call.path === '/notifications')")).toBe(true);
}
