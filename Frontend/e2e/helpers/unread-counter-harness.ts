import { expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import ar from "../../src/i18n/messages/ar";
import en from "../../src/i18n/messages/en";

let bundle: string, styles = "";
export async function buildUnreadHarness() {
  const chunks = path.resolve(".next/static/chunks");
  styles = fs.readdirSync(chunks).filter(file => file.endsWith(".css"))
    .map(file => fs.readFileSync(path.join(chunks, file), "utf8")).filter(css => css.includes(".container-wesal")).join("\n");
  const mocks: Record<string, string> = {
    "next/link": "export default function Link({children,prefetch,...props}){return <a {...props}>{children}</a>}",
    "next/navigation": `import{useSyncExternalStore}from'react';const sub=f=>{window.addEventListener('ui',f);return()=>window.removeEventListener('ui',f)};
      export const usePathname=()=>useSyncExternalStore(sub,()=>window.ui.path);export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({push(){}});`,
    "@/components/layout/LanguageProvider": "export const useUiLang=()=>window.lang;",
    "@/components/brand/MabroukFigure": "export default()=>null;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/hooks/useOwnedHallAccess": "import{UNLOCKED_HALL_ACCESS}from'@/lib/hall-access';export const useOwnedHallAccess=()=>({flagsReady:true,access:UNLOCKED_HALL_ACCESS});",
    "@/components/messages/OwnerConfirmPaymentBar": "export default()=>null;",
    "@/hooks/useContactAdmin": "export const useContactAdmin=()=>({preferredHallId:null});",
    "@/hooks/useAccountAccess": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useAccountAccess(){const a=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount),role=getStoredAuth()?.user?.role;return{ready:true,authenticated:!!a,sessionKey:a?.userId??null,userId:a?.userId??null,displayName:a?.userId,role,isProfessional:['EventCoordinator','Photographer'].includes(role),isAdmin:role==='Admin',isHallOwner:role==='HallOwner'}}`,
    "@/hooks/useUserIdentity": "export{useAccountAccess as useUserIdentity}from'@/hooks/useAccountAccess';",
    "@/i18n": `const catalogs=${JSON.stringify({ ar, en })};export const t=(key,vars={})=>Object.entries(vars).reduce((s,[k,v])=>s.replaceAll('{'+k+'}',String(v)),catalogs[window.lang][key]??key);export const useT=()=>t;export const useTranslateLang=()=>window.lang;`,
    "@microsoft/signalr": `export const HubConnectionState={Connected:'Connected',Disconnected:'Disconnected',Connecting:'Connecting',Reconnecting:'Reconnecting'};
      export class HubConnectionBuilder{withUrl(url,options){this.options=options;return this}withAutomaticReconnect(){return this}configureLogging(){return this}build(){const handlers=new Map();const hub={state:'Disconnected',options:this.options,
        on(n,f){handlers.set(n,f)},off(n){handlers.delete(n)},onreconnected(f){this.reconnected=f},onclose(f){this.closed=f},start(){this.state='Connected';return Promise.resolve()},stop(){this.state='Disconnected';return Promise.resolve()},
        invoke(method,...args){window.hubCalls.push({method,args});return Promise.resolve()},emit(n,p){handlers.get(n)?.(p)},reconnect(){this.reconnected?.()}};window.hubs.push(hub);return hub}}`,
    "@/lib/api": `import{ApiError}from'@/lib/api-error';import{getAccessToken}from'@/lib/auth-token';export const apiOrigin=()=>location.origin;
      const row=n=>({conversationId:'chat-'+n,kind:'CustomerProvider',hallId:'',hallName:'',otherParticipantId:'peer',otherParticipantName:'Peer '+n,lastMessagePreview:'Hello',lastMessageAt:'2026-11-27T10:00:00Z',createdAt:'2026-11-27T10:00:00Z',...window.rowOverrides?.['chat-'+n],unreadMessageCount:window.rowUnread[n]??(n===1||n===101?2:0),isUnread:(window.rowUnread[n]??(n===1||n===101?2:0))>0});
      export default{get(p,c={}){
        if(p.endsWith('/unread-count'))return new Promise((resolve,reject)=>{const call={path:p,token:getAccessToken(),signal:c.signal,aborted:false,resolve(value){resolve({data:{unreadCount:value??(p.includes('admin-account')?window.adminTotal:p.includes('professional')?window.customerTotal:window.total)}})},raw(data){resolve({data})},reject(status=500){reject(new ApiError('private technical detail',status))}};
          c.signal?.addEventListener('abort',()=>{call.aborted=true;if(!window.ignoreAbort)call.reject()},{once:true});window.countRequests.push(call);
          if(!window.holdCounts){if(window.failAdmin&&p.includes('admin-account'))call.reject(window.failAdmin);else if(window.failCounts)call.reject();else call.resolve()}});
        if(p==='/conversations/admin-account')return Promise.resolve({data:{conversationId:'admin',createdAt:'2026-11-27T10:00:00Z'}});
        if(p==='/professional/conversations'){const page=c.params?.page??1;window.pageRequests.push(page);if(window.failList)return Promise.reject(new ApiError('failed',500));return Promise.resolve({data:{items:Array.from({length:Math.min(100,205-(page-1)*100)},(_,i)=>row((page-1)*100+i+1)),pageNumber:page,pageSize:100,totalCount:205,totalPages:3,hasNextPage:page<3,hasPreviousPage:page>1}})}
        if(p==='/conversations'){window.listRequests.push(getAccessToken());const result={data:[row(1),row(2)]};return window.holdList?new Promise(resolve=>window.heldLists.push(()=>resolve(result))):Promise.resolve(result)}
        if(p.startsWith('/profile/'))return Promise.resolve({data:{userId:'peer',role:'EventCoordinator',approvalStatus:'Approved',isPubliclyAvailable:true,displayName:'Peer',posts:[],offers:[]}});
        if(p.endsWith('/messages')){const id=p.split('/')[2];return Promise.resolve({data:{conversationId:id,hallId:'',hallName:'',messages:[{id:'history-'+id,senderUserId:'peer',senderName:'Peer',content:'Hello',sentAt:'2026-11-27T10:00:00Z'}]}})}
        throw new Error('Unexpected GET '+p)},post(p){if(p.endsWith('/read')){const id=p.split('/')[2],n=Number(id.replace('chat-','')),previous=window.rowUnread[n]??(n===1||n===101?2:0);window.reads.push(id);window.rowUnread[n]=0;window.customerTotal-=previous;window.total-=previous;return Promise.resolve({data:undefined})}throw new Error('Unexpected POST '+p)}};`,
  };
  const result = await build({ stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `import React,{StrictMode,useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';
    import{MessagesInboxProvider,useMessagesInbox}from'./src/components/messages/MessagesInboxProvider';import Inbox from'./src/components/seeker-dashboard/SeekerMessagesPage';import Panel from'./src/components/messages/MessagesInboxPanel';import Navbar from'./src/components/layout/NavbarMessagesButton';
    import{rememberUserBookings}from'./src/lib/user-bookings-store';import Alert from './src/hooks/useIncomingMessageAlert';import * as notificationStore from './src/lib/platform-notifications-store';import{createMessageDeliveryLedger}from'./src/lib/message-delivery-ledger';import{useUnreadCount,refreshUnreadCount,applyUnreadCount}from'./src/hooks/useUnreadCount';import{setAccessToken}from'./src/lib/auth-token';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{readAuthenticatedAccount}from'./src/lib/authenticated-account';
    const q=new URLSearchParams(location.search);window.lang=q.get('lang')||'ar';document.documentElement.dir=lang==='ar'?'rtl':'ltr';window.listRequests=[];window.heldLists=[];window.rowOverrides={};window.countRequests=[];window.pageRequests=[];window.hubs=[];window.hubCalls=[];window.reads=[];window.rowUnread={};window.total=41;window.customerTotal=37;window.adminTotal=4;window.holdCounts=q.has('held');window.ignoreAbort=q.has('ignore-abort');window.failCounts=q.has('fail');window.failAdmin=q.has('admin-fail')?500:q.has('admin-absent')?404:0;
    window.rememberBookings=rememberUserBookings;window.bookingEvents=[];for(const n of ['wesal-booking-accepted','wesal-booking-rejected'])window.addEventListener(n,e=>bookingEvents.push(e.detail));window.notificationStore=notificationStore;window.createLedger=createMessageDeliveryLedger;window.visibility='visible';Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.visibility});window.ui={path:q.has('list')?'/profile/messages':'/discover',mounted:true};window.updateUi=patch=>{window.ui={...ui,...patch};window.dispatchEvent(new Event('ui'))};
    window.login=(id='A',role=q.get('role')||'RegisteredUser')=>{const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,role,name:id}})};login();window.logout=clearAuthSession;window.refresh=refreshUnreadCount;window.pushCount=applyUnreadCount;window.account=readAuthenticatedAccount;
    window.incoming=(id='chat-201',own=false)=>{if(!own){window.total++;window.customerTotal++}const n=Number(id.replace('chat-',''));window.rowUnread[n]=(window.rowUnread[n]??0)+(own?0:1);for(const h of hubs.filter(h=>h.state==='Connected'))h.emit('MessageReceived',{conversationId:id,messageId:'event-'+total,senderUserId:own?account().userId:'peer',content:'Incoming',sentAt:new Date().toISOString(),...window.rowOverrides?.['chat-'+n],unreadMessageCount:window.rowUnread[n]})};
    window.visibilityChange=value=>{window.visibility=value?'visible':'hidden';document.dispatchEvent(new Event('visibilitychange'))};window.reconnect=()=>hubs.filter(h=>h.state==='Connected').forEach(h=>h.reconnect());
    function Counter({id}){const h=useUnreadCount();window.counters={...window.counters,[id]:h};return <output data-testid={'counter-'+id}>{JSON.stringify({count:h.count,ready:h.ready,refreshing:h.refreshing,error:h.error})}</output>}
    function Workspace(){const inbox=useMessagesInbox(),ui=useSyncExternalStore(f=>{window.addEventListener('ui',f);return()=>window.removeEventListener('ui',f)},()=>window.ui);window.inbox=inbox;
      return ui.mounted?<><Counter id='one'/><Counter id='two'/><Navbar/>{q.has('alerts')&&<Alert/>}{ui.path.includes('/messages')&&<div style={{height:700,display:'flex'}}><Inbox/></div>}{inbox.isOpen&&<Panel/>}</>:null}
    const root=createRoot(document.getElementById('root'));root.render(<StrictMode><MessagesInboxProvider><Workspace/></MessagesInboxProvider></StrictMode>);window.destroy=()=>root.unmount();` },
    bundle: true, write: false, platform: "browser", jsx: "automatic", loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "unread-io", setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path: name }) => name in mocks ? { path: name, namespace: "stub" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: name }) => ({ contents: mocks[name], loader: "tsx", resolveDir: process.cwd() }));
    } }],
  }); bundle = result.outputFiles[0].text;
}

export async function mountUnreadHarness(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => route.request().url().includes("/unread-counter-test")
    ? route.fulfill({ contentType: "text/html", body: '<html><body><div id="root"></div></body></html>' }) : route.abort());
  await page.goto(`http://localhost:3000/unread-counter-test?${query}`); await page.addScriptTag({ content: bundle });
  expect(styles).toContain("container-wesal"); await page.addStyleTag({ content: styles });
  await expect.poll(async () => errors.length ? errors.join("; ") : page.getByTestId("counter-one").count()).toBe(1);
}

export async function countRequests(page: Page, expected: number) {
  await expect.poll(() => page.evaluate(`countRequests.length===${expected}?${expected}:JSON.stringify(countRequests.map(r=>({path:r.path,token:r.token,aborted:r.aborted})))`)).toBe(expected);
}
export async function resolveCount(page: Page, index: number, count: number) {
  await page.evaluate(({ index, count }) => (window as unknown as { countRequests: Array<{ resolve: (n: number) => void }> }).countRequests[index].resolve(count), { index, count });
}
export async function expectCount(page: Page, count: number) {
  await expect.poll(() => page.evaluate("counters.one.count")).toBe(count);
  await expect.poll(() => page.evaluate("counters.one.ready")).toBe(true);
  await expect.poll(() => page.evaluate("counters.two.count")).toBe(count);
}
