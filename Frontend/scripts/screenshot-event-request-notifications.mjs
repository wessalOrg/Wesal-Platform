/**
 * One-off screenshots for Task 5 AR notification variants.
 * Run: node scripts/screenshot-event-request-notifications.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-task5",
);
fs.mkdirSync(outDir, { recursive: true });

const mocks = {
  "next/navigation": "export const useRouter=()=>({push:href=>window.opened.push(href)});",
  "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
  "@/hooks/useUserIdentity": `import{useSyncExternalStore}from'react';import{readNotificationAccount,subscribeNotificationAccount}from'@/lib/notification-account';import{getStoredAuth}from'@/lib/auth-storage';
    export function useUserIdentity(){const account=useSyncExternalStore(subscribeNotificationAccount,readNotificationAccount);return{authenticated:!!account,role:getStoredAuth()?.user?.role,isAdmin:getStoredAuth()?.user?.role==='Admin',isHallOwner:getStoredAuth()?.user?.role==='HallOwner'}}`,
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang);`,
  "@/lib/api": `import{getStoredAuth}from'@/lib/auth-storage';import{ApiError}from'@/lib/api-error';export const apiOrigin=()=>location.origin;
    export default{get(path,config={}){const owner=getStoredAuth()?.user?.id;const call={path,params:config.params,owner};window.requests.push(call);
      let data;if(path.endsWith('/unread-count'))data=window.rows.filter(x=>!x.isRead).length;else{const pageNumber=config.params.page,pageSize=config.params.pageSize,totalCount=window.rows.length,totalPages=Math.ceil(totalCount/pageSize);
        const items=window.rows.slice((pageNumber-1)*pageSize,pageNumber*pageSize).map(x=>({...x}));
        data={items,pageNumber,pageSize,totalCount,totalPages,hasNextPage:pageNumber<totalPages,hasPreviousPage:pageNumber>1};}
      return new Promise((resolve,reject)=>{call.resolve=()=>resolve({data});call.reject=()=>reject(new ApiError('Failure',500));
        if(!(window.deferred&&path==='/notifications')){if(window.fail&&path==='/notifications')call.reject();else call.resolve()}})},
      put(path){const call={path,owner:getStoredAuth()?.user?.id};window.writes.push(call);return new Promise(resolve=>{call.resolve=()=>{if(path.endsWith('/read-all'))window.rows.forEach(x=>x.isRead=true);else{const id=path.split('/').at(-2),row=window.rows.find(x=>x.id===id);if(row)row.isRead=true;}resolve({data:{updatedCount:1}})};call.resolve()})}};`,
};

const bundle = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `import React from'react';import{createRoot}from'react-dom/client';
    import Feed from'./src/components/notifications/NotificationsFeed';import{useNotifications}from'./src/hooks/useNotifications';
    import{setStoredAuth}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';
    window.requests=[];window.writes=[];window.opened=[];window.lang=window.seedLang||'ar';
    window.id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
    window.kind=window.seedRole==='HallOwner'?'EVENT_REQUEST_HALL':window.seedRole==='EventCoordinator'?'EVENT_REQUEST_DECORATION_GIFTS':'EVENT_REQUEST_PHOTOGRAPHY';
    window.make=(n)=>({id:id(n),type:kind,title:'طلب مناسبة جديد',body:window.restBody,createdAt:new Date(Date.UTC(2020,0,1,0,0,-n)).toISOString(),isRead:false,readAt:null,actionTarget:'Conversation',targetId:id(999),conversationId:id(999),payloadJson:JSON.stringify({eventRequestId:id(n+1000),seekerId:'seeker-user',fullName:'سلمى أحمد',eventDate:'2026-12-01',eventType:'زفاف',serviceType:kind==='EVENT_REQUEST_HALL'?'HALL':kind==='EVENT_REQUEST_DECORATION_GIFTS'?'DECORATION_GIFTS':'PHOTOGRAPHY'})});
    window.restBody=kind==='EVENT_REQUEST_HALL'?'الباحث "سلمى أحمد" يبحث عن صالة في تاريخ "2026-12-01" بمناسبة "زفاف". انقر هنا للتواصل معه عن قاعتك وعروضك.':kind==='EVENT_REQUEST_DECORATION_GIFTS'?'الباحث "سلمى أحمد" يبحث عن محلات تزيين وهدايا في تاريخ "2026-12-01" بمناسبة "زفاف". انقر هنا للتواصل معه عن منتجاتك وعروضك.':'الباحث "سلمى أحمد" يبحث عن مصورين في تاريخ "2026-12-01" بمناسبة "زفاف". انقر هنا للتواصل معه عن تصويرك وعروضك.';
    window.rows=[make(1)];
    const token='account-A';setAccessToken(token);setStoredAuth({token,user:{id:'A',role:window.seedRole||'Photographer'}});
    document.documentElement.dir='rtl';document.documentElement.lang='ar';
    function Probe(){useNotifications();return null}
    function App(){return <div className="mx-auto max-w-2xl p-4 bg-[#faf7f5] min-h-screen"><h1 className="mb-4 text-lg font-bold text-[#5a372d]">إشعارات طلب المناسبة</h1><Probe/><Feed/></div>}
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

const recipients = [
  { role: "HallOwner", file: "hall-owner-ar.png" },
  { role: "EventCoordinator", file: "coordinator-ar.png" },
  { role: "Photographer", file: "photographer-ar.png" },
];

const browser = await chromium.launch({ channel: "chrome" });
for (const recipient of recipients) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html lang='ar' dir='rtl'><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/notifications");
  await page.evaluate((role) => {
    window.seedRole = role;
    window.seedLang = "ar";
  }, recipient.role);
  await page.addStyleTag({
    content: `
      body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#faf7f5}
      .wesal-notify-item{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:.5rem .75rem;width:100%;border-radius:1rem;border:1px solid #e8ddd6;background:#fff;padding:1rem;text-align:start}
      .wesal-notify-item--unread{background:#f8ece8}
      button{font:inherit;cursor:pointer;background:none}
    `,
  });
  await page.addScriptTag({ content: bundle });
  await page.waitForSelector('[data-testid="platform-notifications-feed"]');
  await page.screenshot({
    path: path.join(outDir, recipient.file),
    fullPage: true,
  });
  await page.close();
}
await browser.close();
console.log("screenshots written to", outDir);
