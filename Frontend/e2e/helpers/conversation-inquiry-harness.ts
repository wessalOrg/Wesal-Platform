import { expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import ar from "../../src/i18n/messages/ar";
import en from "../../src/i18n/messages/en";

let bundle: string;
let styles: string;

export async function buildInquiryHarness() {
  const chunks = path.resolve(".next/static/chunks");
  styles = fs.readdirSync(chunks).filter(file => file.endsWith(".css"))
    .map(file => fs.readFileSync(path.join(chunks, file), "utf8")).filter(css => css.includes(".container-wesal")).join("\n");
  const mocks: Record<string, string> = {
    "next/link": "export default function Link({children,prefetch,...props}){return <a {...props}>{children}</a>}",
    "next/navigation": `import{useSyncExternalStore}from'react';const subscribe=f=>{window.addEventListener('ui',f);return()=>window.removeEventListener('ui',f)};
      export const usePathname=()=>useSyncExternalStore(subscribe,()=>window.ui.path);export const useSearchParams=()=>new URLSearchParams(useSyncExternalStore(subscribe,()=>window.ui.search||''));
      const navigate=p=>{window.navigations.push(p);window.updateUi({path:p.split('?')[0],search:p.split('?')[1]||''})};
      const router={push:navigate,replace:navigate};export const useRouter=()=>router;`,
    "@/components/layout/LanguageProvider": "export const useUiLang=()=>window.lang;",
    "@/components/brand/MabroukFigure": "export default()=>null;",
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/realtime-logger": "export const realtimeLogger={log(){}};",
    "@/hooks/useOwnedHallAccess": "import{UNLOCKED_HALL_ACCESS}from'@/lib/hall-access';export const useOwnedHallAccess=()=>({flagsReady:true,access:UNLOCKED_HALL_ACCESS});",
    "@/components/messages/OwnerConfirmPaymentBar": "export default()=>null;",
    "@/hooks/useProfessionalReviewNotes": "export const useProfessionalReviewNotes=()=>({notes:null,loading:false});",
    "@/hooks/useHallOwnerHalls": "export const useHallOwnerHalls=()=>({halls:[],isLoading:false});",
    "@/components/auth/AuthProvider": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useAuth(){const a=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount);return{session:{isAuthenticated:!!a,role:getStoredAuth()?.user?.role??'Guest'},status:'ready',isLoggingOut:false}};`,
    "@/hooks/useAccountAccess": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useAccountAccess(){const a=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount),u=getStoredAuth()?.user;
        return{ready:true,authenticated:!!a,sessionKey:a?.userId??null,userId:a?.userId??null,displayName:u?.name,role:u?.role,isProfessional:['EventCoordinator','Photographer'].includes(u?.role),isHallOwner:u?.role==='HallOwner',isAdmin:u?.role==='Admin'}}`,
    "@/i18n": `const catalogs=${JSON.stringify({ ar, en })};export const t=(key,vars={})=>Object.entries(vars).reduce((s,[k,v])=>s.replaceAll('{'+k+'}',String(v)),catalogs[window.lang][key]??key);export const useT=()=>t;export const useTranslateLang=()=>window.lang;`,
    "@/services/conversation-realtime": `const incoming=new Set(),messages=new Set();window.deliver=payload=>{incoming.forEach(f=>f(payload));messages.forEach(f=>f(payload))};
      export const subscribeIncomingMessages=f=>{incoming.add(f);return()=>incoming.delete(f)};export const subscribeUnreadCounts=()=>()=>{};export const subscribeConversationMessages=(id,f)=>{const listener=x=>{if(x.conversationId===id)f(x)};messages.add(listener);return()=>messages.delete(listener)};export const subscribeConversationReconnect=()=>()=>{};
      export const setConversationOpen=id=>window.presence.push(id);export const markConversationReadOnHub=(id,current=()=>true)=>{if(current())window.hubReads.push(id)};`,
    "@/lib/api": `import{ApiError}from'@/lib/api-error';import{getAccessToken}from'@/lib/auth-token';export const apiOrigin=()=>location.origin;
      const row=id=>({conversationId:id,kind:'CustomerProvider',hallId:'',hallName:'',otherParticipantId:'provider',otherParticipantName:'Provider',createdAt:'2026-11-27T10:00:00Z',unreadMessageCount:1,isUnread:true});
      export default{async get(p,config={}){window.getCalls.push(p);if(p.endsWith('/unread-count'))return{data:{unreadCount:window.inboxFixture?(p.includes('admin-account')?2:7):2}};
        if(window.inboxFixture&&(p==='/professional/conversations'||p==='/conversations/admin-account')){
          const fixture=window.inboxFixture,number=config.params?.page||1,owner=getAccessToken();
          return new Promise((resolve,reject)=>{const call={path:p,page:number,owner,aborted:false,
            succeed(value=p==='/conversations/admin-account'?fixture.admin:fixture.pages[number]){if(value===null)reject(new ApiError('missing',404));else resolve({data:value})},
            fail(status=500){reject(new ApiError('Temporary failure',status))}};
            config.signal?.addEventListener('abort',()=>{call.aborted=true;if(!window.ignoreAbort)reject(new DOMException('Aborted','AbortError'))},{once:true});
            window.inboxRequests.push(call);if(!window.holdInbox||p==='/conversations/admin-account')call.succeed()})}
        if(p==='/discover')return{data:{items:[],pageNumber:1,pageSize:12,totalCount:0,totalPages:0}};
        if(p.startsWith('/offers/')){const id=p.slice('/offers/'.length),data=window.offers[id]||{id,ownerUserId:'provider',content:'Exact offer '+id,oldPrice:200,offerPrice:100,startsAt:'2020-01-01T00:00:00Z',endsAt:'2099-01-01T00:00:00Z',images:[]};
          return new Promise((resolve,reject)=>{const call={id,token:getAccessToken(),aborted:false,succeed(value=data){resolve({data:value})},fail(status=500){reject(new ApiError('Technical backend detail',status))}};
            config.signal?.addEventListener('abort',()=>{call.aborted=true;if(!window.ignoreAbort)reject(new DOMException('Aborted','AbortError'))},{once:true});window.offerCalls.push(call);
            if(!window.deferOffers){const status=window.offerErrors[id];if(status)call.fail(status);else call.succeed()}})}
        if(p==='/conversations/admin-account')throw new ApiError('missing',404);
        if(p==='/conversations'||p==='/professional/conversations')return{data:{items:['old-thread','new-thread'].map(row),pageNumber:1,pageSize:100,totalCount:2,totalPages:1,hasNextPage:false,hasPreviousPage:false}};
        if(p.startsWith('/profile/'))return{data:{userId:'provider',role:'EventCoordinator',approvalStatus:'Approved',isPubliclyAvailable:true,displayName:'Provider',posts:[],offers:[]}};
        if(p.endsWith('/messages')){const id=p.split('/')[2];if(window.holdThread)return new Promise((resolve,reject)=>{window.threadCalls.push({id,succeed(){resolve({data:{conversationId:id,hallId:'',hallName:'',messages:window.histories[id]||[]}})},fail(){reject(new ApiError('errors.thread.load',500))}})});return{data:{conversationId:id,hallId:'',hallName:'',messages:window.histories[id]||[{id:'history-'+id,senderUserId:'provider',senderName:'Provider',content:'Existing history '+id,sentAt:'2026-11-27T10:00:00Z',contextPostId:'context-'+id,contextTitle:'Post context',contextItemAvailable:true}]}}}
        throw new Error('Unexpected GET '+p)},
        post(p,body,config={}){if(p.endsWith('/messages')&&p.startsWith('/conversations/')){window.sent.push({path:p,body});return Promise.resolve({data:{id:'saved-'+window.sent.length,content:body.content,clientRequestId:body.clientRequestId,senderUserId:'account-A',sentAt:'2026-11-27T10:00:00Z'}})}if(p.endsWith('/read')){window.reads.push({id:p.split('/')[2],token:getAccessToken()});return Promise.resolve({data:undefined})}
          if(window.inboxFixture&&p==='/conversations/contact-admin-account'){window.adminContacts.push(p);return Promise.resolve({data:{conversationId:window.inboxFixture.admin.conversationId,isExisting:true}})}
          if(window.noSignalSupport)config={...config,signal:undefined};
          if(!/^\\/(posts|offers|professionals)\\//.test(p))throw new Error('Unexpected POST '+p);
          return new Promise((resolve,reject)=>{const call={path:p,body,token:getAccessToken(),signal:config.signal,aborted:false,settled:false,
            succeed(id){this.settled=true;resolve({data:{conversationId:id,contextPostId:p.startsWith('/posts/')?p.split('/')[2]:null,contextOfferId:p.startsWith('/offers/')?p.split('/')[2]:null,isExisting:true}})},
            fail(status=500){this.settled=true;reject(new ApiError('Technical backend detail',status))}};
            const abort=()=>{call.aborted=true;if(!window.ignoreAbort){call.settled=true;reject(new DOMException('Aborted','AbortError'))}};
            if(config.signal?.aborted)abort();else config.signal?.addEventListener('abort',abort,{once:true});window.calls.push(call)})}};`,
  };
  const result = await build({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `import React,{StrictMode,useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';
      import NavbarMessagesButton from'./src/components/layout/NavbarMessagesButton';import Thread from'./src/components/messages/MessageThreadView';import Composer from'./src/components/messages/MessageComposer';import{MessagesInboxProvider,useOptionalMessagesInbox}from'./src/components/messages/MessagesInboxProvider';import Panel from'./src/components/messages/MessagesInboxPanel';import Inbox from'./src/components/messages/MessagesInbox';
      import{useStartContentConversation}from'./src/hooks/useStartContentConversation';import{useStartProfessionalConversation}from'./src/hooks/useStartProfessionalConversation';
      import{setAccessToken}from'./src/lib/auth-token';import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{readConversationViewing}from'./src/lib/conversation-viewing';
      import Feedback from'./src/components/messages/ConversationInquiryFeedback';import Menu from'./src/components/posts/PostActionsMenu';import Community from'./src/components/community/PostsAndOffersView';import Discover from'./src/components/discover/DiscoverPageView';import{readConversationContext}from'./src/lib/conversation-context';
      import Dashboard from'./src/components/seeker-dashboard/SeekerMessagesPage';import Pending from'./src/components/auth/pending-account/PendingProfessionalAccountPanel';
      const query=new URLSearchParams(location.search);window.lang=query.get('lang')||'ar';document.documentElement.dir=lang==='ar'?'rtl':'ltr';window.ignoreAbort=query.has('ignore-abort');window.noSignalSupport=query.has('no-cancel');window.calls=[];window.reads=[];window.hubReads=[];window.presence=[];window.navigations=[];window.opened=[];window.results=[];window.starts={};window.savedStarts={};window.retries={};
      window.ui={path:query.has('page')?'/profile/messages':'/discover',initiators:true,contentPage:false,search:''};window.updateUi=patch=>{window.ui={...ui,...patch};window.dispatchEvent(new Event('ui'))};
      window.sent=[];window.threadCalls=[];window.getCalls=[];window.offerCalls=[];window.offers={};window.offerErrors={};window.histories={};window.context=readConversationContext;window.inboxRequests=[];window.adminContacts=[];
      window.login=(id='account-A',role='RegisteredUser',suffix='token')=>{const token=id+'-'+suffix;setAccessToken(token);setStoredAuth({token,user:{id,role,name:id}})};window.login();window.logout=clearAuthSession;window.view=readConversationViewing;
      function Initiator({id}){const content=useStartContentConversation(),profile=useStartProfessionalConversation();
        window.retries[id]=profile.error?profile.retry:content.retry;
        window.starts[id]=(kind,target)=>{const options={onOpened:()=>{window.opened.push(id+':'+target);window.onOpenedAction?.()},draft:'Draft '+target};
          const promise=kind==='profile'?profile.start(target,options):content.start(kind,target,options);return promise.then(value=>{window.results.push(value?.conversationId??null)})};
        return <div data-testid={'initiator-'+id} data-starting={content.starting||profile.starting}><button onClick={()=>window.starts[id]('post','post-'+id)}>Post {id}</button><button onClick={()=>window.starts[id]('offer','offer-'+id)}>Offer {id}</button><button onClick={()=>window.starts[id]('profile','provider-'+id)}>Profile {id}</button><output>{content.error||profile.error||''}</output>{query.has('feedback')&&<Feedback error={content.error||profile.error} onRetry={()=>void(profile.error?profile.retry():content.retry())}/>}</div>}
      function PageThread(){const[draft,setDraft]=React.useState('Page draft');return <div data-testid='standalone-page' style={{height:500,display:'flex'}}><Thread status='ready' thread={{conversationId:'page-thread',hallId:'',hallName:'',messages:[]}} conversationId='page-thread' currentUserId='account-A' title='Page conversation' draft={draft} onDraftChange={setDraft} composerEnabled onSend={text=>window.pageSent=text} onRetryLoad={()=>{}} onRetrySend={()=>{}}/></div>}
      function Duplicates(){const[a,A]=React.useState('First'),[b,B]=React.useState('Second');return <div data-testid='duplicate-composers'><Composer id='same-prefix' value={a} onChange={A} disabled={false} onSend={()=>{}} promptAttach/><Composer id='same-prefix' value={b} onChange={B} disabled={false} onSend={()=>{}} promptAttach/></div>}
      function Workspace(){const inbox=useOptionalMessagesInbox(),ui=useSyncExternalStore(f=>{window.addEventListener('ui',f);return()=>window.removeEventListener('ui',f)},()=>window.ui);
        window.inbox=inbox;window.unmountWorkspace=()=>root.unmount();return <>{query.has('a11y')&&<><button data-testid='background-before'>Before</button>{ui.trigger!==false&&<NavbarMessagesButton/>}<button data-testid='background-after'>After</button>{ui.pageComposer&&<PageThread/>}{ui.duplicateComposers&&<Duplicates/>}</>}{ui.initiators&&<><Initiator id='one'/><Initiator id='two'/></>}<output id='inbox-state'>{JSON.stringify({open:inbox?.isOpen??false,selected:inbox?.selectedId??null,rows:inbox?.conversations.map(c=>c.conversationId)??[]})}</output>
        {ui.menu&&<Menu postId={ui.menuPost||'menu-post'} providerUserId={ui.menuProvider} profileHref={null}/>}
        {ui.contentPage&&(ui.path==='/posts-and-offers'?<Community/>:ui.path==='/discover'?<Discover/>:null)}
        {ui.pendingPhase&&!ui.path.includes('/messages')&&<Pending phase={ui.pendingPhase} role={ui.role||'Photographer'} roleLabel='Professional'/>}
        {inbox&&ui.path.includes('/messages')&&<div style={{height:700,display:'flex'}}>{ui.dashboard?<Dashboard/>:<Inbox/>}</div>}{inbox?.isOpen&&ui.panel!==false&&<Panel/>}</>}
      const root=createRoot(document.getElementById('root'));root.render(<StrictMode>{query.has('no-provider')?<Workspace/>:<MessagesInboxProvider><Workspace/></MessagesInboxProvider>}</StrictMode>);` },
    bundle: true, write: false, platform: "browser", jsx: "automatic", loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "inquiry-io", setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path: name }) => name in mocks ? { path: name, namespace: "stub" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: name }) => ({ contents: mocks[name], loader: "tsx", resolveDir: process.cwd() }));
    } }],
  });
  bundle = result.outputFiles[0].text;
  styles += fs.readFileSync(path.resolve("src/components/offers/professional-offer-details.css"), "utf8");
}

export async function mountInquiryHarness(page: Page, query = "") {
  await page.route("**/*", route => route.request().url().includes("/inquiry-lifecycle-test")
    ? route.fulfill({ contentType: "text/html", body: '<html><body><div id="root"></div></body></html>' }) : route.abort());
  await page.goto(`http://localhost:3000/inquiry-lifecycle-test?${query}`);
  await page.addScriptTag({ content: bundle });
  expect(styles).toContain("container-wesal"); await page.addStyleTag({ content: styles });
  await expect(page.getByTestId("initiator-one")).toBeVisible();
}

export async function startInquiry(page: Page, kind = "post", target = "post-one", owner = "one") {
  const before = await page.evaluate("calls.length") as number;
  await page.evaluate(({ kind, target, owner }) => { void (window as unknown as { starts: Record<string, (kind: string, target: string) => Promise<void>> }).starts[owner](kind, target); }, { kind, target, owner });
  await expect.poll(() => page.evaluate("calls.length")).toBe(before + 1);
  return before;
}

export async function settleInquiry(page: Page, index: number, id = "old-thread", status?: number) {
  await page.evaluate(({ index, id, status }) => {
    const call = (window as unknown as { calls: Array<{ succeed: (id: string) => void; fail: (status: number) => void }> }).calls[index];
    if (status) call.fail(status); else call.succeed(id);
  }, { index, id, status });
}
