/**
 * INT-07 QA closure: browser-level Ahmed multi-role journey, concurrency,
 * refreshEpoch, and field-error lifecycle through real FE modules + HTTP mocks.
 * Does NOT prove live backend fan-out, delivery, or database persistence.
 */
import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";

const id = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

function futureDate(days = 28): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const CONFIG_ARRAY = [
  {
    value: "GRADUATION",
    label: "حفل تخرج",
    hallQuestion: "هل تحتاج لقاعة أو مكان تعمل فيه حفل تخرجك؟",
    decorationsAndGiftsQuestion: "هل تحتاج لخدمة التزيين والهدايا؟",
    photographersQuestion: "هل تحتاج لمصور مناسبات؟",
  },
  {
    value: "WEDDING",
    label: "زفاف",
    hallQuestion: "قاعة؟",
    decorationsAndGiftsQuestion: "تزيين؟",
    photographersQuestion: "مصور؟",
  },
  {
    value: "NEWBORN",
    label: "حفل مولود",
    hallQuestion: "قاعة؟",
    decorationsAndGiftsQuestion: "تزيين؟",
    photographersQuestion: "مصور؟",
  },
  {
    value: "WORKSHOP",
    label: "ورشة عمل",
    hallQuestion: "قاعة؟",
    decorationsAndGiftsQuestion: "تزيين؟",
    photographersQuestion: "مصور؟",
  },
  {
    value: "IMPORTANT_EVENT",
    label: "حدث مهم",
    hallQuestion: "قاعة؟",
    decorationsAndGiftsQuestion: "تزيين؟",
    photographersQuestion: "مصور؟",
  },
  {
    value: "YOUTH_PARTY",
    label: "حفلة شباب",
    hallQuestion: "قاعة؟",
    decorationsAndGiftsQuestion: "تزيين؟",
    photographersQuestion: "مصور؟",
  },
];

let formBundle = "";
let messagingBundle = "";

test.beforeAll(async () => {
  const langMock = `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||'ar');`;
  const authMock = `
    export function useAuth(){
      return {
        session:{isAuthenticated:true,role:window.authRole||'RegisteredUser',userName:window.authName||'أحمد',userId:window.authUserId||'seeker-ahmed'},
        status:window.authStatus||'ready', isLoggingOut:!!window.authLoggingOut,
        refreshSession:async()=>{}, logout:async()=>{window.authLoggingOut=true}, applyIdentity:()=>{}, applyLocalSession:()=>{}
      };
    }
    export function AuthProvider({children}){return children;}
  `;
  const scopeMock = `
    const stableScope={capture:()=>()=>!window.unmounted,isActive:()=>!window.unmounted,activate(){},dispose(){}};
    function isCurrent(){return !window.accountSwitched && !window.unmounted;}
    export function useAuthenticatedRequestScope(){
      return {
        account:window.authUserId||'seeker-ahmed',
        scope:stableScope,
        isCurrent
      };
    }
  `;

  const apiMock = `import{ApiError}from'@/lib/api-error';
    function match(url,re){const m=String(url).match(re);return m?m[1]:null;}
    export const apiOrigin=()=>location.origin;
    export default{
      get(url,config={}){
        const call={method:'GET',url,owner:window.authUserId};
        window.requests=window.requests||[]; window.requests.push(call);
        return new Promise((resolve,reject)=>{
          call.resolve=(data)=>resolve({data});
          call.reject=(err)=>reject(err||new ApiError('fail',500));
          config.signal?.addEventListener('abort',()=>{call.aborted=true;reject(Object.assign(new Error('canceled'),{code:'ERR_CANCELED'}));});
          if(window.holdConfig && String(url).includes('/event-requests/configuration')){ call.pending=true; return; }
          if(window.holdDetails && String(url).includes('/conversations/')){ call.pending=true; return; }
          if(String(url).includes('/event-requests/configuration')){ call.resolve(window.configPayload); return; }
          const conv=match(url,/\\/conversations\\/([^/?]+)/);
          if(conv){
            const row=window.shared?.detailsById?.[conv];
            if(!row){ call.reject(new ApiError('Not found',404)); return; }
            call.resolve(row); return;
          }
          if(String(url).includes('/messages') || String(url).match(/\\/conversations\\/[^/]+\\/messages/)){
            const cid=match(url,/conversations\\/([^/?]+)/) || window.selectedConversation;
            call.resolve(window.shared?.messagesById?.[cid] || []); return;
          }
          if(String(url).includes('/notifications')){
            call.resolve(window.shared?.notificationsByUser?.[window.authUserId] || []); return;
          }
          call.reject(new ApiError('Unhandled GET '+url,404));
        });
      },
      post(url,body,config={}){
        const call={method:'POST',url,body,owner:window.authUserId};
        window.requests=window.requests||[]; window.requests.push(call);
        return new Promise((resolve,reject)=>{
          call.resolve=(data,status=201)=>resolve({data,status});
          call.reject=(err)=>reject(err||new ApiError('fail',500));
          config.signal?.addEventListener('abort',()=>{call.aborted=true;reject(Object.assign(new Error('canceled'),{code:'ERR_CANCELED'}));});
          if(window.holdPost && String(url).includes('/event-requests') && !String(url).includes('configuration')){
            call.pending=true; window.pendingPost=call; return;
          }
          if(String(url).includes('/event-requests') && !String(url).includes('configuration')){
            if(window.forceSubmitError){
              call.reject(window.forceSubmitError); return;
            }
            window.lastSubmitBody=body;
            window.submitCount=(window.submitCount||0)+1;
            const services=[];
            if(body?.needsHall) services.push('HALL');
            if(body?.needsDecorationAndGifts) services.push('DECORATION_GIFTS');
            if(body?.needsPhotographers) services.push('PHOTOGRAPHY');
            call.resolve({
              id: window.shared?.requestId || '00000000-0000-0000-0000-000000000100',
              createdAt:'2026-12-11T12:00:00Z',
              eventDate: body.eventDate,
              eventType: body.eventType,
              eventTypeLabel:'حفل تخرج',
              servicesToNotify: services,
            }, 201);
            return;
          }
          if(String(url).includes('/messages')){
            const cid=match(url,/conversations\\/([^/?]+)/) || window.selectedConversation;
            const msg={id:'msg-'+Date.now(),senderUserId:window.authUserId,senderName:window.authName,content:body?.content||body?.Content||'',sentAt:new Date().toISOString(),delivery:'sent'};
            window.shared=window.shared||{messagesById:{}};
            window.shared.messagesById=window.shared.messagesById||{};
            window.shared.messagesById[cid]=[...(window.shared.messagesById[cid]||[]),msg];
            window.lastMessageBody=body;
            call.resolve(msg,200); return;
          }
          call.reject(new ApiError('Unhandled POST '+url,404));
        });
      }
    };`;

  const plugins = (mocks: Record<string, string>) => [
    {
      name: "mocks",
      setup(b: {
        onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void;
        onLoad: (
          o: { filter: RegExp; namespace?: string },
          cb: (a: { path: string }) => unknown,
        ) => void;
      }) {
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
  ];

  const define = {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_API_BASE_URL": '"http://127.0.0.1/api/v1"',
    "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK": '""',
    "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE": '""',
    "process.env.VERCEL_ENV": '""',
  };

  formBundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React from'react';import{createRoot}from'react-dom/client';
import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
import{submitEventRequest}from'./src/services/event-request-submit';
window.lang=window.lang||'ar';document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
window.requests=[];window.submitCount=0;
createRoot(document.getElementById('root')).render(
  <div data-testid="int07-form-stage">
    <EventRequestForm submitter={(snap,opts)=>submitEventRequest(snap,opts)}/>
  </div>
);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      loader: { ".css": "empty" },
      define,
      plugins: plugins({
        "@/components/layout/LanguageProvider": langMock,
        "@/components/auth/AuthProvider": authMock,
        "@/hooks/useAuthenticatedRequestScope": scopeMock,
        "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
        "@/lib/api": apiMock,
      }) as never,
    })
  ).outputFiles[0].text;

  messagingBundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React,{useMemo,useState}from'react';import{createRoot}from'react-dom/client';
import{useEventRequestConversationContext}from'./src/hooks/useEventRequestConversationContext';
import EventRequestContextCard from'./src/components/messages/EventRequestContextCard';
import{mapServerNotification}from'./src/lib/platform-notification-mapper';
import{resolveNotificationActionUrl}from'./src/lib/platform-notification-routes';
import{setStoredAuth}from'./src/lib/auth-storage';
import{setAccessToken}from'./src/lib/auth-token';
import api from'@/lib/api';
window.lang=window.lang||'ar';document.documentElement.dir='rtl';
window.requests=[];
setAccessToken('tok-'+window.authUserId);
setStoredAuth({token:'tok-'+window.authUserId,user:{id:window.authUserId,role:window.authRole}});
window.id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');

function Thread({conversationId,refreshEpoch}){
  const ctx=useEventRequestConversationContext(conversationId,{refreshEpoch,disabled:window.disableEr});
  const messages=window.shared?.messagesById?.[conversationId]||[];
  const[sending,setSending]=useState(false);
  return <div data-testid="thread" data-conversation={conversationId||''}>
    {ctx?<EventRequestContextCard context={ctx}/>:<p data-testid="no-event-request-context">none</p>}
    <ul data-testid="message-list">{messages.map(m=><li key={m.id} data-testid={'msg-'+m.id}>{m.senderName}: {m.content}</li>)}</ul>
    <div data-testid="message-composer">
      <textarea data-testid="message-input" defaultValue="" />
      <button type="button" data-testid="message-send" disabled={sending} onClick={async()=>{
        const el=document.querySelector('[data-testid="message-input"]');
        const text=(el&&'value' in el?String(el.value):'').trim();
        if(!text||!conversationId||sending) return;
        setSending(true);
        try {
          await api.post('/conversations/'+conversationId+'/messages',{content:text});
          if(el&&'value' in el) el.value='';
          window.composerSent=true;
        } finally { setSending(false); }
      }}>إرسال</button>
    </div>
  </div>;
}

function App(){
  const[selected,setSelected]=useState(window.seedConversation||null);
  const[epoch,setEpoch]=useState(0);
  const[phase,setPhase]=useState(window.seedConversation?'thread':'notifications');
  window.selectConversation=(cid)=>{window.selectedConversation=cid; setSelected(cid); setEpoch(e=>e+1); setPhase('thread');};
  window.openInboxRefresh=()=>setEpoch(e=>e+1);
  window.setPhase=(p)=>setPhase(p);
  const rows=useMemo(()=> (window.shared?.notificationsByUser?.[window.authUserId]||[]).map(dto=>{
    const mapped=mapServerNotification(dto, window.authRole);
    return mapped?{...mapped,id:String(dto.id)}:null;
  }).filter(Boolean),[epoch,phase]);
  return <div data-testid="int07-messaging-stage" data-phase={phase} data-role={window.authRole} data-epoch={epoch}>
    {phase==='notifications'?<ul data-testid="notification-list">{
      rows.length?rows.map(n=>(
        <li key={n.id} data-testid={'notif-'+n.type}>
          <button type="button" data-testid={'open-'+n.type} onClick={()=>{
            const href=resolveNotificationActionUrl(n.type,n.metadata,n.action_url,n.audience,window.authRole);
            window.lastNavHref=href;
            const u=new URL(href,'https://wesal.invalid');
            const cid=u.searchParams.get('conversation_id');
            if(cid) window.selectConversation(cid);
          }}>{n.title||n.type}</button>
          <span data-testid={'notif-body-'+n.type}>{n.body}</span>
        </li>
      )):<li data-testid="no-event-request-notifications">none</li>
    }</ul>:null}
    {phase==='thread'?<Thread conversationId={selected} refreshEpoch={epoch}/>:null}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      loader: { ".css": "empty" },
      define,
      plugins: plugins({
        "@/components/layout/LanguageProvider": langMock,
        "@/components/auth/AuthProvider": authMock,
        "@/hooks/useAuthenticatedRequestScope": scopeMock,
        "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
        "@/lib/api": apiMock,
      }) as never,
    })
  ).outputFiles[0].text;
});

type SharedState = {
  requestId: string;
  eventDate: string;
  detailsById: Record<string, Record<string, unknown>>;
  notificationsByUser: Record<string, unknown[]>;
  messagesById: Record<string, unknown[]>;
};

function buildShared(eventDate: string): SharedState {
  const requestId = id(100);
  const hallConv = id(1);
  const photoConv = id(2);
  const payload = (service: string) =>
    JSON.stringify({
      eventRequestId: requestId,
      seekerId: "seeker-ahmed",
      fullName: "أحمد",
      eventDate,
      eventType: "GRADUATION",
      serviceType: service,
    });
  return {
    requestId,
    eventDate,
    detailsById: {
      [hallConv]: {
        conversationId: hallConv,
        hallId: null,
        hallName: "",
        initiatorUserId: "seeker-ahmed",
        ownerUserId: "hall-owner",
        createdAt: "2026-12-01T10:00:00Z",
        isExisting: true,
        kind: "CustomerProvider",
        contextPostId: null,
        contextOfferId: null,
        eventRequestId: requestId,
        eventRequestSeekerName: "أحمد",
        eventRequestDate: eventDate,
        eventRequestType: "GRADUATION",
        eventRequestTypeLabel: "حفل تخرج",
        eventRequestService: "HALL",
      },
      [photoConv]: {
        conversationId: photoConv,
        hallId: null,
        hallName: "",
        initiatorUserId: "seeker-ahmed",
        ownerUserId: "photographer",
        createdAt: "2026-12-01T10:00:00Z",
        isExisting: true,
        kind: "CustomerProvider",
        contextPostId: null,
        contextOfferId: null,
        eventRequestId: requestId,
        eventRequestSeekerName: "أحمد",
        eventRequestDate: eventDate,
        eventRequestType: "GRADUATION",
        eventRequestTypeLabel: "حفل تخرج",
        eventRequestService: "PHOTOGRAPHY",
      },
    },
    notificationsByUser: {
      "hall-owner": [
        {
          id: id(501),
          kind: "EVENT_REQUEST_HALL",
          title: "طلب مناسبة جديد",
          body: 'الباحث "أحمد" يبحث عن صالة في تاريخ "' + eventDate + '" بمناسبة "حفل تخرج".',
          isRead: false,
          createdAt: "2026-12-11T12:01:00Z",
          conversationId: hallConv,
          targetId: hallConv,
          payloadJson: payload("HALL"),
        },
      ],
      photographer: [
        {
          id: id(502),
          kind: "EVENT_REQUEST_PHOTOGRAPHY",
          title: "طلب تصوير",
          body: 'الباحث "أحمد" يبحث عن مصورين في تاريخ "' + eventDate + '" بمناسبة "حفل تخرج".',
          isRead: false,
          createdAt: "2026-12-11T12:01:00Z",
          conversationId: photoConv,
          targetId: photoConv,
          payloadJson: payload("PHOTOGRAPHY"),
        },
      ],
      coordinator: [],
      "seeker-ahmed": [],
    },
    messagesById: {
      [hallConv]: [],
      [photoConv]: [],
    },
  };
}

async function blank(page: Page) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html lang='ar' dir='rtl'><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/");
}

async function pickToday(page: Page) {
  await page.getByTestId("event-request-date").click();
  await page.getByRole("button", { name: /اليوم|Today/i }).click();
}

async function mountForm(page: Page, shared: SharedState) {
  await blank(page);
  await page.evaluate(
    ({ shared, config }) => {
      Object.assign(window, {
        authRole: "RegisteredUser",
        authUserId: "seeker-ahmed",
        authName: "أحمد",
        lang: "ar",
        shared,
        configPayload: config,
        holdConfig: false,
        holdPost: false,
        holdDetails: false,
        forceSubmitError: null,
        unmounted: false,
        accountSwitched: false,
      });
    },
    { shared, config: CONFIG_ARRAY },
  );
  await page.addStyleTag({
    content: `.consult-date-panel{position:fixed;inset:auto 1rem 1rem auto;z-index:50;background:#fff;border:1px solid #ccc;padding:8px}.consult-date-day{min-width:2rem;min-height:2rem}`,
  });
  await page.addScriptTag({ content: formBundle });
}

async function mountMessaging(
  page: Page,
  shared: SharedState,
  opts: { role: string; userId: string; name: string; conversation?: string },
) {
  await blank(page);
  await page.evaluate(
    ({ shared, opts }) => {
      Object.assign(window, {
        authRole: opts.role,
        authUserId: opts.userId,
        authName: opts.name,
        lang: "ar",
        shared,
        seedConversation: opts.conversation || null,
        selectedConversation: opts.conversation || null,
        disableEr: false,
        holdDetails: false,
        unmounted: false,
        accountSwitched: false,
      });
    },
    { shared, opts },
  );
  await page.addScriptTag({ content: messagingBundle });
}

test.describe("INT-07 Ahmed browser multi-role journey", () => {
  test("seeker → hall → photographer → coordinator → seeker reload", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const planned = futureDate(28);
    const shared = buildShared(planned);

    // A — Seeker submission
    const seeker = await browser.newPage();
    await mountForm(seeker, shared);
    await expect(seeker.getByTestId("event-request-form")).toBeVisible();
    await seeker.getByTestId("event-request-full-name").fill("أحمد");
    await pickToday(seeker);
    await seeker.getByTestId("event-request-type-GRADUATION").click();
    await expect(seeker.getByTestId("event-request-services")).toBeVisible();
    await seeker.getByTestId("event-request-service-hall-yes").click();
    await seeker.getByTestId("event-request-service-decoration_gifts-no").click();
    await seeker.getByTestId("event-request-service-photography-yes").click();
    await expect
      .poll(async () =>
        seeker.locator('[data-testid="event-request-form"]').getAttribute("data-ready"),
      )
      .toBe("true");
    await seeker.getByTestId("event-request-submit").click();
    await expect(seeker.getByTestId("event-request-success")).toBeVisible({
      timeout: 15000,
    });
    const submitCount = await seeker.evaluate(() => window.submitCount);
    expect(submitCount).toBe(1);
    const body = await seeker.evaluate(() => window.lastSubmitBody as Record<string, unknown>);
    expect(body).toMatchObject({
      fullName: "أحمد",
      eventType: "GRADUATION",
      needsHall: true,
      needsDecorationAndGifts: false,
      needsPhotographers: true,
    });
    expect(String(body.eventDate)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const submittedDate = String(body.eventDate);
    // Align shared details dates with actual submitted calendar day
    shared.eventDate = submittedDate;
    for (const key of Object.keys(shared.detailsById)) {
      shared.detailsById[key].eventRequestDate = submittedDate;
    }
    await expect(seeker.getByTestId("event-request-success")).toContainText("أصحاب القاعات");
    await expect(seeker.getByTestId("event-request-success")).toContainText("المصورون");
    await expect(seeker.getByTestId("event-request-success")).not.toContainText("منسقو المناسبات");
    // Intended categories only — copy must not claim completed delivery to providers.
    await expect(seeker.getByTestId("event-request-success")).not.toContainText(
      "تم إشعار المزودين بنجاح",
    );
    await expect(seeker.getByTestId("event-request-success")).toContainText(
      "سيتم إشعار مزودي الخدمات",
    );

    // B — Hall owner
    const hall = await browser.newPage();
    await mountMessaging(hall, shared, {
      role: "HallOwner",
      userId: "hall-owner",
      name: "مالك",
    });
    await expect(hall.getByTestId("notif-event_request_hall")).toBeVisible();
    await expect(hall.getByTestId("notif-body-event_request_hall")).toContainText("أحمد");
    await hall.evaluate(() =>
      document.querySelector<HTMLButtonElement>('[data-testid="open-event_request_hall"]')?.click(),
    );
    await expect(hall.getByTestId("event-request-context-card")).toBeVisible();
    await expect(hall.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-service",
      "HALL",
    );
    expect(await hall.evaluate(() => window.lastNavHref)).toContain(
      `/owner/messages?conversation_id=${id(1)}`,
    );
    await expect(hall.getByTestId("message-input")).toBeVisible();
    await hall.evaluate(async () => {
      const el = document.querySelector<HTMLTextAreaElement>('[data-testid="message-input"]');
      if (el) el.value = "مرحبا أحمد، القاعة متاحة";
      document.querySelector<HTMLButtonElement>('[data-testid="message-send"]')?.click();
    });
    await expect
      .poll(() => hall.evaluate(() => window.composerSent === true), { timeout: 15000 })
      .toBe(true);
    expect(await hall.evaluate(() => window.lastMessageBody)).toMatchObject({
      content: "مرحبا أحمد، القاعة متاحة",
    });
    // Sync controlled message store back to Node shared state for later contexts.
    shared.messagesById[id(1)] = (await hall.evaluate(
      (cid) => window.shared?.messagesById?.[cid] || [],
      id(1),
    )) as unknown[];

    // C — Photographer
    const photo = await browser.newPage();
    await mountMessaging(photo, shared, {
      role: "Photographer",
      userId: "photographer",
      name: "مصور",
    });
    await expect(photo.getByTestId("notif-event_request_photography")).toBeVisible();
    await photo.evaluate(() =>
      document
        .querySelector<HTMLButtonElement>('[data-testid="open-event_request_photography"]')
        ?.click(),
    );
    await expect(photo.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-service",
      "PHOTOGRAPHY",
    );
    expect(await photo.evaluate(() => window.lastNavHref)).toContain(
      `/profile/messages?conversation_id=${id(2)}`,
    );
    await photo.evaluate(() => {
      const el = document.querySelector<HTMLTextAreaElement>('[data-testid="message-input"]');
      if (el) el.value = "يمكنني التصوير";
      document.querySelector<HTMLButtonElement>('[data-testid="message-send"]')?.click();
    });
    await expect
      .poll(() => photo.evaluate(() => window.composerSent === true), { timeout: 15000 })
      .toBe(true);
    shared.messagesById[id(2)] = (await photo.evaluate(
      (cid) => window.shared?.messagesById?.[cid] || [],
      id(2),
    )) as unknown[];

    // D — Coordinator excluded
    const coord = await browser.newPage();
    await mountMessaging(coord, shared, {
      role: "EventCoordinator",
      userId: "coordinator",
      name: "منسق",
    });
    await expect(coord.getByTestId("no-event-request-notifications")).toBeVisible();

    // E — Seeker conversation + reload via refreshEpoch
    const seekerThread = await browser.newPage();
    await mountMessaging(seekerThread, shared, {
      role: "RegisteredUser",
      userId: "seeker-ahmed",
      name: "أحمد",
      conversation: id(1),
    });
    await expect(seekerThread.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-event-request-id",
      id(100),
    );
    await expect(seekerThread.getByTestId("message-list")).toContainText("مرحبا أحمد");
    await seekerThread.evaluate(() => {
      const el = document.querySelector<HTMLTextAreaElement>('[data-testid="message-input"]');
      if (el) el.value = "شكراً";
      document.querySelector<HTMLButtonElement>('[data-testid="message-send"]')?.click();
    });
    await expect
      .poll(() => seekerThread.evaluate(() => window.composerSent === true), {
        timeout: 15000,
      })
      .toBe(true);
    shared.messagesById[id(1)] = (await seekerThread.evaluate(
      (cid) => window.shared?.messagesById?.[cid] || [],
      id(1),
    )) as unknown[];
    await seekerThread.evaluate(() => window.openInboxRefresh());
    await expect(seekerThread.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-service",
      "HALL",
    );
    await expect(seekerThread.getByTestId("message-list")).toContainText("شكراً");

    for (const page of [seeker, hall, photo, coord, seekerThread]) {
      const urls = await page.evaluate(() =>
        ((window as unknown as { requests?: { url: string }[] }).requests || []).map((r) =>
          String(r.url),
        ),
      );
      for (const url of urls) expect(url).not.toMatch(/wesal\.ps|api\.wesal/);
      await page.close();
    }
  });
});

test.describe("INT-07 concurrency browser", () => {
  test("double-click submit produces exactly one POST", async ({ page }) => {
    const shared = buildShared(futureDate());
    await mountForm(page, shared);
    await page.getByTestId("event-request-full-name").fill("أحمد");
    await pickToday(page);
    await page.getByTestId("event-request-type-GRADUATION").click();
    await page.getByTestId("event-request-service-hall-yes").click();
    await page.getByTestId("event-request-service-decoration_gifts-no").click();
    await page.getByTestId("event-request-service-photography-yes").click();
    await expect
      .poll(async () =>
        page.locator('[data-testid="event-request-form"]').getAttribute("data-ready"),
      )
      .toBe("true");
    await page.evaluate(() => {
      window.holdPost = true;
    });
    const submit = page.getByTestId("event-request-submit");
    await submit.click();
    await submit.click({ force: true });
    await page.keyboard.press("Enter");
    await expect
      .poll(() => page.evaluate(() => (window.requests || []).filter((r: { method: string; url: string }) => r.method === "POST" && String(r.url).includes("/event-requests")).length))
      .toBe(1);
    await page.evaluate(() => {
      const call = window.pendingPost;
      if (call) {
        const body = call.body;
        const services = [];
        if (body?.needsHall) services.push("HALL");
        if (body?.needsPhotographers) services.push("PHOTOGRAPHY");
        call.resolve({
          id: "00000000-0000-0000-0000-000000000100",
          createdAt: "2026-12-11T12:00:00Z",
          eventDate: body.eventDate,
          eventType: body.eventType,
          eventTypeLabel: "حفل تخرج",
          servicesToNotify: services,
        });
      }
      window.holdPost = false;
    });
    await expect(page.getByTestId("event-request-success")).toBeVisible();
  });

  test("stale conversation-details A cannot overwrite B", async ({ page }) => {
    const shared = buildShared(futureDate());
    await mountMessaging(page, shared, {
      role: "RegisteredUser",
      userId: "seeker-ahmed",
      name: "أحمد",
      conversation: id(1),
    });
    await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-service",
      "HALL",
    );
    await page.evaluate(() => {
      window.holdDetails = true;
    });
    await page.evaluate(() => window.selectConversation(window.id?.(2) || "00000000-0000-0000-0000-000000000002"));
    // While held, previous card must not linger as wrong identity
    await expect(page.getByTestId("no-event-request-context")).toBeVisible();
    await page.evaluate(() => {
      window.holdDetails = false;
      for (const call of (window.requests || []).filter((r: { pending?: boolean }) => r.pending)) {
        const match = String(call.url).match(/\/conversations\/([^/?]+)/);
        const row = window.shared?.detailsById?.[match?.[1] || ""];
        call.resolve(row);
      }
    });
    await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-service",
      "PHOTOGRAPHY",
    );
  });

  test("refreshEpoch replaces Request A with Request B atomically", async ({
    page,
  }) => {
    const shared = buildShared(futureDate());
    await mountMessaging(page, shared, {
      role: "HallOwner",
      userId: "hall-owner",
      name: "مالك",
      conversation: id(1),
    });
    await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-event-request-id",
      id(100),
    );
    await page.evaluate(() => {
      const conv = "00000000-0000-0000-0000-000000000001";
      window.shared.detailsById[conv] = {
        ...window.shared.detailsById[conv],
        eventRequestId: "00000000-0000-0000-0000-000000000200",
        eventRequestSeekerName: "سارة",
        eventRequestDate: "2027-01-10",
        eventRequestType: "WEDDING",
        eventRequestTypeLabel: "زفاف",
        eventRequestService: "DECORATION_GIFTS",
      };
      window.openInboxRefresh();
    });
    await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-event-request-id",
      id(200),
    );
    await expect(page.getByTestId("event-request-context-seeker")).toContainText("سارة");
    await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
      "data-service",
      "DECORATION_GIFTS",
    );
  });

  test("authoritative null context removes previous card", async ({ page }) => {
    const shared = buildShared(futureDate());
    await mountMessaging(page, shared, {
      role: "HallOwner",
      userId: "hall-owner",
      name: "مالك",
      conversation: id(1),
    });
    await expect(page.getByTestId("event-request-context-card")).toBeVisible();
    await page.evaluate(() => {
      const conv = "00000000-0000-0000-0000-000000000001";
      window.shared.detailsById[conv] = {
        ...window.shared.detailsById[conv],
        eventRequestId: null,
        eventRequestSeekerName: null,
        eventRequestDate: null,
        eventRequestType: null,
        eventRequestTypeLabel: null,
        eventRequestService: null,
      };
      window.openInboxRefresh();
    });
    await expect(page.getByTestId("no-event-request-context")).toBeVisible();
  });
});

test.describe("INT-07 field-error lifecycle", () => {
  test("backend field errors render, clear per-field, then explicit resubmit succeeds", async ({
    page,
  }) => {
    // Dedicated injectable-submitter harness (actual form UI, no production mock path).
    const errorBundle = (
      await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: "tsx",
          contents: `import React,{useRef}from'react';import{createRoot}from'react-dom/client';
import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
import{ApiError}from'@/lib/api-error';
window.lang='ar';document.documentElement.dir='rtl';
let failOnce=true;
const submitter=async(snapshot)=>{
  window.lastSnapshot=snapshot;
  window.submitAttempts=(window.submitAttempts||0)+1;
  if(failOnce){
    failOnce=false;
    throw new ApiError('Validation failed',400,{FullName:['الاسم مطلوب'],EventDate:['تاريخ غير صالح']});
  }
  return {id:'00000000-0000-0000-0000-000000000100',createdAt:'2026-12-11T12:00:00Z',eventTypeLabel:snapshot.eventTypeLabel,notifiedGroups:['hall','photography']};
};
createRoot(document.getElementById('root')).render(<EventRequestForm submitter={submitter}/>);`,
        },
        bundle: true,
        write: false,
        platform: "browser",
        jsx: "automatic",
        loader: { ".css": "empty" },
        define: {
          "process.env.NODE_ENV": '"development"',
          "process.env.NEXT_PUBLIC_API_BASE_URL": '"http://127.0.0.1/api/v1"',
          "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK": '""',
          "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE": '"1"',
          "process.env.VERCEL_ENV": '""',
        },
        plugins: [
          {
            name: "mocks",
            setup(b) {
              const mocks: Record<string, string> = {
                "@/components/layout/LanguageProvider": `export const useUiLang=()=>'ar';`,
                "@/components/auth/AuthProvider": `export function useAuth(){return{session:{isAuthenticated:true,role:'RegisteredUser',userName:'أحمد'},status:'ready',isLoggingOut:false,refreshSession:async()=>{},logout:async()=>{},applyIdentity:()=>{},applyLocalSession:()=>{}};} export function AuthProvider({children}){return children;}`,
                "@/hooks/useAuthenticatedRequestScope": `export function useAuthenticatedRequestScope(){return{account:'u',scope:{},isCurrent:()=>true};}`,
              };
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

    await blank(page);
    await page.addStyleTag({
      content: `.consult-date-panel{position:fixed;inset:auto 1rem 1rem auto;z-index:50;background:#fff;border:1px solid #ccc;padding:8px}.consult-date-day{min-width:2rem;min-height:2rem}`,
    });
    await page.addScriptTag({ content: errorBundle });
    await expect(page.getByTestId("event-request-form")).toBeVisible();
    await page.getByTestId("event-request-full-name").fill("أحمد");
    await pickToday(page);
    await page.getByTestId("event-request-type-GRADUATION").click();
    await page.getByTestId("event-request-service-hall-yes").click();
    await page.getByTestId("event-request-service-decoration_gifts-no").click();
    await page.getByTestId("event-request-service-photography-yes").click();
    await expect
      .poll(async () =>
        page.locator('[data-testid="event-request-form"]').getAttribute("data-ready"),
      )
      .toBe("true");
    await page.getByTestId("event-request-submit").click();
    await expect(page.locator("#event-request-full-name-error")).toBeVisible();
    await expect(page.locator("#event-request-date-error")).toBeVisible();
    const nameBefore = await page.getByTestId("event-request-full-name").inputValue();
    expect(nameBefore).toBe("أحمد");
    await page.getByTestId("event-request-full-name").fill("أحمد محمد");
    await expect(page.locator("#event-request-full-name-error")).toHaveCount(0);
    await expect(page.locator("#event-request-date-error")).toBeVisible();
    await page.getByTestId("event-request-submit").click();
    await expect(page.getByTestId("event-request-success")).toBeVisible();
    expect(await page.evaluate(() => window.submitAttempts)).toBe(2);
  });
});
