import { expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import ar from "../../src/i18n/messages/ar";
import en from "../../src/i18n/messages/en";

let bundle: string, styles: string;
export async function buildNavigationHarness() {
  const chunks = path.resolve(".next/static/chunks");
  styles = fs.readdirSync(chunks).filter(f => f.endsWith(".css")).map(f => fs.readFileSync(path.join(chunks, f), "utf8"))
    .filter(css => css.includes(".container-wesal")).join("\n");
  const mocks: Record<string, string> = {
    "next/link": "export default function Link({children,prefetch,...p}){return <a {...p}>{children}</a>}",
    "next/navigation": `import{useSyncExternalStore}from'react';const sub=f=>{window.addEventListener('route',f);return()=>window.removeEventListener('route',f)};
      export const usePathname=()=>useSyncExternalStore(sub,()=>location.pathname);export const useSearchParams=()=>new URLSearchParams(useSyncExternalStore(sub,()=>location.search));
      const router={push:p=>window.navigate(p),replace:p=>window.navigate(p,true)};export const useRouter=()=>router;`,
    "@/components/layout/LanguageProvider": "export const useUiLang=()=>window.lang;",
    "@/components/brand/MabroukFigure": "export default()=>null;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/hooks/useContactAdmin": "export const useContactAdmin=()=>({preferredHallId:null});",
    "@/hooks/useOwnedHallAccess": "import{UNLOCKED_HALL_ACCESS}from'@/lib/hall-access';export const useOwnedHallAccess=()=>({flagsReady:true,access:UNLOCKED_HALL_ACCESS});",
    "@/components/messages/OwnerConfirmPaymentBar": "export default()=>null;",
    "@/components/messages/MessageNotificationBanner": "import Actual from'./src/components/messages/MessageNotificationBanner';export default function Banner(props){window.bannerAction=props.item?()=>props.onOpen(props.item):null;return <Actual {...props}/>}",
    "@/hooks/useUserIdentity": "export{useAccountAccess as useUserIdentity}from'@/hooks/useAccountAccess';",
    "@/hooks/useAccountAccess": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useAccountAccess(){const a=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount),u=getStoredAuth()?.user;return{ready:true,authenticated:!!a,sessionKey:a?.userId??null,userId:a?.userId??null,displayName:u?.name,role:u?.role,isAdmin:u?.role==='Admin',isHallOwner:u?.role==='HallOwner',isProfessional:['EventCoordinator','Photographer'].includes(u?.role)}}`,
    "@/i18n": `const catalogs=${JSON.stringify({ ar, en })};export const t=(key,vars={})=>Object.entries(vars).reduce((s,[k,v])=>s.replaceAll('{'+k+'}',String(v)),catalogs[window.lang][key]??key);export const useT=()=>t;export const useTranslateLang=()=>window.lang;`,
    "@/services/conversation-realtime": `const incoming=new Set();export const subscribeIncomingMessages=f=>{incoming.add(f);return()=>incoming.delete(f)};window.emit=p=>incoming.forEach(f=>f(p));
      export const subscribeConversationMessages=()=>()=>{};export const subscribeUnreadCounts=()=>()=>{};export const subscribeConversationReconnect=()=>()=>{};
      export const setConversationOpen=id=>window.presence.push(id);export const markConversationReadOnHub=(id,current=()=>true)=>{if(current())window.hubReads.push(id)};`,
    "@/lib/api": `import{getAccessToken}from'@/lib/auth-token';import{ApiError}from'@/lib/api-error';export const apiOrigin=()=>location.origin;
      const row=id=>({conversationId:id,kind:window.peerKind||'CustomerProvider',hallId:'',hallName:'',otherParticipantId:'peer',otherParticipantName:'Peer '+id,lastMessagePreview:'Hello',lastMessageAt:'2026-01-01T00:00:00Z',createdAt:'2026-01-01T00:00:00Z',unreadMessageCount:1,isUnread:true});
      export default{get(p,c={}){const token=getAccessToken();window.gets.push({p,token,params:c.params});
        if(p==='/notifications/unread-count')return Promise.resolve({data:window.notificationRows.filter(x=>!x.isRead).length});
        if(p.endsWith('/unread-count'))return Promise.resolve({data:{unreadCount:2}});
        if(p==='/notifications')return Promise.resolve({data:{items:window.notificationRows,pageNumber:1,pageSize:40,totalCount:window.notificationRows.length,totalPages:window.notificationRows.length?1:0,hasNextPage:false,hasPreviousPage:false}});
        if(p==='/admin/subscriptions')return Promise.resolve({data:[]});
        if(p==='/conversations/admin-account')return window.adminThread?Promise.resolve({data:{conversationId:window.adminThread,createdAt:'2026-01-01T00:00:00Z'}}):Promise.reject(new ApiError('missing',404));
        if(p==='/conversations'||p==='/professional/conversations')return Promise.resolve({data:{items:window.inboxIds.map(row),pageNumber:1,pageSize:100,totalCount:window.inboxIds.length,totalPages:1,hasNextPage:false,hasPreviousPage:false}});
        if(p.startsWith('/profile/'))return Promise.resolve({data:{userId:'peer',role:'Photographer',approvalStatus:'Approved',isPubliclyAvailable:true,displayName:'Peer',posts:[],offers:[]}});
        if(p.endsWith('/messages')){const id=p.split('/')[2];return new Promise((resolve,reject)=>{const call={id,token,resolve(){resolve({data:{conversationId:id,hallId:'',hallName:'',messages:[{id:'history-'+id,senderUserId:'peer',senderName:'Peer',content:token+' history '+id,sentAt:'2026-01-01T00:00:00Z'}]}})},fail(status=500){reject(new ApiError('PRIVATE technical detail',status))}};window.threads.push(call);if(!window.holdThreads){if(window.failThreads)call.fail(window.failThreads);else call.resolve()}})}
        throw new Error('Unexpected GET '+p)},post(p,b){window.posts.push({p,b,token:getAccessToken()});if(p.endsWith('/read'))return Promise.resolve({data:undefined});throw new Error('Unexpected POST '+p)},
        put(p){window.writes.push(p);for(const r of notificationRows)if(p.includes(r.id)||p.endsWith('read-all'))r.isRead=true;return Promise.resolve({data:undefined})}};`,
  };
  bundle = (await build({ stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `import React,{StrictMode,useState,useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';
    import{MessagesInboxProvider,useMessagesInbox}from'./src/components/messages/MessagesInboxProvider';import Panel from'./src/components/messages/MessagesInboxPanel';import Dashboard from'./src/components/seeker-dashboard/SeekerMessagesPage';
    import Admin from'./src/components/admin/messages/AdminMessagesPage';import Alert from'./src/hooks/useIncomingMessageAlert';import Feed from'./src/components/notifications/NotificationsFeed';import Dropdown from'./src/components/notifications/NotificationsDropdown';
    import{useNotifications}from'./src/hooks/useNotifications';import{useAccountAccess}from'@/hooks/useAccountAccess';import{setAccessToken}from'./src/lib/auth-token';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';
    import*as store from'./src/lib/platform-notifications-store';import{currentNotificationRequests}from'./src/lib/notification-requests';import{readNotificationAccount}from'./src/lib/notification-account';import{readConversationViewing}from'./src/lib/conversation-viewing';
    const q=new URLSearchParams(location.search);window.lang=q.get('lang')||'en';document.documentElement.dir=lang==='ar'?'rtl':'ltr';window.gets=[];window.threads=[];window.posts=[];window.writes=[];window.presence=[];window.hubReads=[];window.navigations=[];window.notificationRows=[];window.inboxIds=['A','B'];window.showDropdown=false;window.view=readConversationViewing;
    window.navigate=(p,replace=false)=>{navigations.push(p);history[replace?'replaceState':'pushState']({},'',p);window.dispatchEvent(new Event('route'))};window.addEventListener('popstate',()=>window.dispatchEvent(new Event('route')));
    window.login=(id='account-A',role=q.get('role')||'Admin')=>{const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,role,name:id}})};login();window.logout=clearAuthSession;window.store=store;window.account=readNotificationAccount;
    window.refreshNotifications=()=>currentNotificationRequests(readNotificationAccount())?.refreshList(true);
    window.incoming=(id='A')=>window.emit({conversationId:id,message:{id:'msg-'+id,senderUserId:'peer',senderName:'Peer '+id,content:'Incoming '+id,sentAt:new Date().toISOString()}});
    window.pushMessage=(id='A')=>store.pushPlatformNotification({type:'new_message',audience:q.get('role')==='HallOwner'?'owner':q.get('role')&&q.get('role')!=='Admin'?'seeker':'admin',title:'Message '+id,body:'Body '+id,metadata:{conversation_id:id},action_url:'/profile/messages?conversation_id='+encodeURIComponent(id),toast:false});
    function App(){const a=useAccountAccess(),inbox=useMessagesInbox(),n=useNotifications(),[dropdown,setDropdown]=useState(false);const route=useSyncExternalStore(f=>{window.addEventListener('route',f);return()=>window.removeEventListener('route',f)},()=>location.pathname+location.search);window.inbox=inbox;window.notifications=n;
      return <><Alert/><output id='route'>{route}</output><output id='notification-state'>{JSON.stringify({user:n.account?.userId,ids:n.items.map(i=>i.id)})}</output>
      <button id='dropdown' onClick={()=>setDropdown(v=>!v)}>Notifications</button>
      {dropdown?<Dropdown audience={a.isAdmin?'admin':a.isHallOwner?'owner':'seeker'} panelId='dropdown-panel' onClose={()=>setDropdown(false)}/>:<Feed/>}
      {route.startsWith('/admin/messages')&&a.isAdmin?<div style={{height:700}}><Admin/></div>:route.includes('/messages')?<div style={{height:700,display:'flex'}}><Dashboard/></div>:null}
      {inbox.isOpen&&<Panel/>}</>}
    createRoot(document.getElementById('root')).render(<StrictMode><MessagesInboxProvider><App/></MessagesInboxProvider></StrictMode>);` },
    bundle: true, write: false, platform: "browser", jsx: "automatic", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"development"' }, plugins: [{ name: "message-navigation-io", setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "stub" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: mocks[path], loader: "tsx", resolveDir: process.cwd() }));
    } }],
  })).outputFiles[0].text;
}

export async function mountNavigationHarness(page: Page, query = "") {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: "text/html", body: '<html><body><div id="root"></div></body></html>' }) : route.abort());
  await page.goto(`http://localhost:3000/msg12-test?${query}`); await page.addScriptTag({ content: bundle });
  await page.addStyleTag({ content: styles });
  await expect.poll(() => errors.length ? errors.join(";") : page.locator("#route").count()).toBe(1);
  return errors;
}
