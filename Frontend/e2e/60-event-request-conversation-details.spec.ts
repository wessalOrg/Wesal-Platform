/**
 * INT-05 controlled end-to-end: Event Request context from conversation details.
 * Does not prove live backend fan-out or database persistence.
 */
import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

let bundle: string;
let styles = "";

test.beforeAll(async () => {
  const chunks = path.resolve(".next/static/chunks");
  if (fs.existsSync(chunks)) {
    styles = fs
      .readdirSync(chunks)
      .filter((f) => f.endsWith(".css"))
      .map((f) => fs.readFileSync(path.join(chunks, f), "utf8"))
      .filter((css) => css.includes("event-request-context-card"))
      .join("\n");
  }

  const mocks: Record<string, string> = {
    "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||'ar');`,
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/api": `import{ApiError}from'@/lib/api-error';
      export const apiOrigin=()=>location.origin;
      export default{get(url,config={}){const call={url,owner:window.userId||'seeker-ahmed'};window.requests.push(call);
        return new Promise((resolve,reject)=>{
          call.resolve=(data)=>resolve({data});
          call.reject=(err)=>reject(err||new ApiError('Failure',500));
          config.signal?.addEventListener('abort',()=>{call.aborted=true;reject(new ApiError('Aborted',0));});
          const id=(url.match(/\\/conversations\\/([^/?]+)/)||[])[1];
          const row=window.detailsById?.[id];
          if(window.holdDetails){call.pending=true;return;}
          if(window.failDetails){call.reject(new ApiError('Server error',500));return;}
          if(!row){call.reject(new ApiError('Not found',404));return;}
          call.resolve(row);
        });
      }};`,
  };

  bundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';
import{useEventRequestConversationContext}from'./src/hooks/useEventRequestConversationContext';
import EventRequestContextCard from'./src/components/messages/EventRequestContextCard';
import{setStoredAuth}from'./src/lib/auth-storage';
import{setAccessToken}from'./src/lib/auth-token';

window.lang=window.seedLang||'ar';
window.userId=window.seedUser||'seeker-ahmed';
window.role=window.seedRole||'RegisteredUser';
window.requests=[];
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;

const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
window.id=id;
window.detailsById={
  [id(1)]:{
    conversationId:id(1),hallId:null,hallName:'',initiatorUserId:'seeker-ahmed',ownerUserId:'hall-owner',
    createdAt:'2026-12-01T10:00:00Z',isExisting:true,kind:'CustomerProvider',
    contextPostId:null,contextOfferId:null,
    eventRequestId:id(100),eventRequestSeekerName:'أحمد',eventRequestDate:window.seedEventDate||'2026-12-25',
    eventRequestType:'GRADUATION',eventRequestTypeLabel:'حفل تخرج',eventRequestService:'HALL',
  },
  [id(2)]:{
    conversationId:id(2),hallId:null,hallName:'',initiatorUserId:'seeker-ahmed',ownerUserId:'photographer',
    createdAt:'2026-12-01T10:00:00Z',isExisting:true,kind:'CustomerProvider',
    contextPostId:null,contextOfferId:null,
    eventRequestId:id(100),eventRequestSeekerName:'أحمد',eventRequestDate:window.seedEventDate||'2026-12-25',
    eventRequestType:'GRADUATION',eventRequestTypeLabel:'حفل تخرج',eventRequestService:'PHOTOGRAPHY',
  },
  [id(3)]:{
    conversationId:id(3),hallId:null,hallName:'',initiatorUserId:'seeker-ahmed',ownerUserId:'normal',
    createdAt:'2026-12-01T10:00:00Z',isExisting:true,kind:'CustomerProvider',
    contextPostId:null,contextOfferId:null,
    eventRequestId:null,eventRequestSeekerName:null,eventRequestDate:null,
    eventRequestType:null,eventRequestTypeLabel:null,eventRequestService:null,
  },
  [id(4)]:{
    conversationId:id(4),hallId:'hall-1',hallName:'Admin Hall',initiatorUserId:'owner',ownerUserId:'admin',
    createdAt:'2026-12-01T10:00:00Z',isExisting:true,kind:'AdminAccount',
    contextPostId:null,contextOfferId:null,
    eventRequestId:null,eventRequestSeekerName:null,eventRequestDate:null,
    eventRequestType:null,eventRequestTypeLabel:null,eventRequestService:null,
  },
};

setAccessToken('test-token');
setStoredAuth({token:'test-token',user:{id:window.userId,role:window.role}});

function Thread({conversationId,disabled=false}){
  const ctx=useEventRequestConversationContext(conversationId,{disabled});
  return <div data-testid="thread" data-conversation={conversationId||''}>
    {ctx?<EventRequestContextCard context={ctx}/>:<p data-testid="no-event-request-context">none</p>}
  </div>;
}

function App(){
  const[selected,setSelected]=useState(window.seedConversation||id(1));
  const[admin,setAdmin]=useState(false);
  const[epoch,setEpoch]=useState(0);
  window.selectConversation=setSelected;
  window.setAdminDisabled=setAdmin;
  window.refreshDetails=()=>setEpoch(v=>v+1);
  window.updateRequestB=()=>{
    const row=window.detailsById[id(1)];
    window.detailsById[id(1)]={...row,eventRequestId:id(200),eventRequestSeekerName:'سارة',
      eventRequestDate:'2027-01-10',eventRequestType:'WEDDING',eventRequestTypeLabel:'زفاف',
      eventRequestService:'DECORATION_GIFTS'};
    setEpoch(v=>v+1);
  };
  window.switchAccount=(userId,role)=>{
    window.userId=userId;window.role=role;
    setAccessToken('token-'+userId);setStoredAuth({token:'token-'+userId,user:{id:userId,role}});
  };
  return <div className="p-4" style={{maxWidth:720,margin:'0 auto'}} key={epoch}>
    <Thread conversationId={selected} disabled={admin}/>
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      loader: { ".css": "empty" },
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "mocks",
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

async function mount(
  page: Page,
  options: {
    lang?: string;
    role?: string;
    user?: string;
    conversation?: string;
    eventDate?: string;
  } = {},
) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/messages");
  await page.evaluate((opts) => {
    Object.assign(window, {
      seedLang: opts.lang ?? "ar",
      seedRole: opts.role ?? "RegisteredUser",
      seedUser: opts.user ?? "seeker-ahmed",
      seedConversation: opts.conversation,
      seedEventDate: opts.eventDate,
      holdDetails: false,
      failDetails: false,
    });
  }, options);
  if (styles) await page.addStyleTag({ content: styles });
  await page.addStyleTag({
    content: `
      body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#faf7f5}
      .event-request-context-card svg{display:block}
    `,
  });
  await page.addScriptTag({ content: bundle });
  await expect.poll(() => page.evaluate("window.requests?.length > 0")).toBe(true);
}

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

function futureEventDate(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 21);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

test("Ahmed hall conversation shows HALL context from conversation details", async ({
  page,
}) => {
  const eventDate = futureEventDate();
  await mount(page, {
    lang: "ar",
    role: "HallOwner",
    user: "hall-owner",
    conversation: id(1),
    eventDate,
  });
  const card = page.getByTestId("event-request-context-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-service", "HALL");
  await expect(card).toHaveAttribute("data-event-request-id", id(100));
  await expect(page.getByTestId("event-request-context-seeker")).toContainText("أحمد");
  await expect(page.getByTestId("event-request-context-service")).toContainText(
    "قاعة مناسبات",
  );
  await expect(page.getByTestId("event-request-context-type")).not.toContainText(
    "GRADUATION",
  );
});

test("Ahmed photographer conversation shows PHOTOGRAPHY context", async ({ page }) => {
  await mount(page, {
    lang: "ar",
    role: "Photographer",
    user: "photographer",
    conversation: id(2),
  });
  const card = page.getByTestId("event-request-context-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-service", "PHOTOGRAPHY");
  await expect(page.getByTestId("event-request-context-service")).toContainText(
    "تصوير المناسبات",
  );
});

test("Seeker opens hall conversation and sees same request identity", async ({
  page,
}) => {
  await mount(page, {
    lang: "ar",
    role: "RegisteredUser",
    user: "seeker-ahmed",
    conversation: id(1),
  });
  await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
    "data-event-request-id",
    id(100),
  );
});

test("Conversation without Event Request context shows no card", async ({ page }) => {
  await mount(page, { conversation: id(3) });
  await expect(page.getByTestId("no-event-request-context")).toBeVisible();
  await expect(page.getByTestId("event-request-context-card")).toHaveCount(0);
});

test("Admin conversation disables Event Request context card", async ({ page }) => {
  await mount(page, { conversation: id(4) });
  await page.evaluate(() => window.setAdminDisabled(true));
  await page.evaluate(() => window.selectConversation(window.id(4)));
  await expect(page.getByTestId("no-event-request-context")).toBeVisible();
  await expect(page.getByTestId("event-request-context-card")).toHaveCount(0);
});

test("Switching conversations clears previous card before new context", async ({
  page,
}) => {
  await mount(page, { conversation: id(1) });
  await expect(page.getByTestId("event-request-context-card")).toBeVisible();
  await page.evaluate(() => {
    window.holdDetails = true;
    window.selectConversation(window.id(2));
  });
  await expect(page.getByTestId("no-event-request-context")).toBeVisible();
  await page.evaluate(() => {
    window.holdDetails = false;
    const pending = window.requests.filter((r) => r.pending);
    for (const call of pending) {
      const match = String(call.url).match(/\/conversations\/([^/?]+)/);
      call.resolve(window.detailsById[match?.[1] ?? ""]);
    }
  });
  await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
    "data-service",
    "PHOTOGRAPHY",
  );
});

test("Authoritative Request B replaces Request A atomically", async ({ page }) => {
  await mount(page, { conversation: id(1) });
  await expect(page.getByTestId("event-request-context-card")).toHaveAttribute(
    "data-event-request-id",
    id(100),
  );
  await page.evaluate(() => window.updateRequestB());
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

test("English UI localizes event type from enum, not raw identifier", async ({
  page,
}) => {
  await mount(page, { lang: "en", conversation: id(1) });
  await expect(page.getByTestId("event-request-context-type")).not.toContainText(
    "GRADUATION",
  );
  await expect(page.getByTestId("event-request-context-service")).toContainText(
    "Event hall",
  );
});

test("Failed details retrieval does not fabricate a card", async ({ page }) => {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/messages");
  await page.evaluate((conversationId) => {
    Object.assign(window, {
      seedLang: "ar",
      seedRole: "RegisteredUser",
      seedUser: "seeker-ahmed",
      seedConversation: conversationId,
      failDetails: true,
      holdDetails: false,
    });
  }, id(1));
  await page.addScriptTag({ content: bundle });
  await expect(page.getByTestId("no-event-request-context")).toBeVisible();
  await expect(page.getByTestId("event-request-context-card")).toHaveCount(0);
});
