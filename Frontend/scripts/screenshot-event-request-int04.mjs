/**
 * INT-04 notification screenshots (controlled fixtures).
 * Run: node scripts/screenshot-event-request-int04.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-int04",
);
fs.mkdirSync(outDir, { recursive: true });

const mocks = {
  "next/navigation": "export const useRouter=()=>({push:()=>{}});",
  "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
  "@/hooks/useUserIdentity": `import{useSyncExternalStore}from'react';import{readNotificationAccount,subscribeNotificationAccount}from'@/lib/notification-account';import{getStoredAuth}from'@/lib/auth-storage';
    export function useUserIdentity(){const account=useSyncExternalStore(subscribeNotificationAccount,readNotificationAccount);return{authenticated:!!account,role:getStoredAuth()?.user?.role,isAdmin:false,isHallOwner:getStoredAuth()?.user?.role==='HallOwner'}}`,
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||window.seedLang||'ar');`,
  "@/lib/api": `import{getStoredAuth}from'@/lib/auth-storage';
    export const apiOrigin=()=>location.origin;
    export default{get(path,config={}){const call={path,params:config.params};window.requests=window.requests||[];window.requests.push(call);
      let data;if(path.endsWith('/unread-count'))data=window.rows.filter(x=>!x.isRead).length;
      else{const pageNumber=config.params.page||1,pageSize=config.params.pageSize||40,totalCount=window.rows.length,totalPages=Math.max(1,Math.ceil(totalCount/pageSize));
        data={items:window.rows.slice((pageNumber-1)*pageSize,pageNumber*pageSize),pageNumber,pageSize,totalCount,totalPages,hasNextPage:pageNumber<totalPages,hasPreviousPage:pageNumber>1};}
      return Promise.resolve({data})},put(){return Promise.resolve({data:{updatedCount:1}})}};`,
};

const js = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
import React from'react';
import{createRoot}from'react-dom/client';
import Feed from'./src/components/notifications/NotificationsFeed';
import{useNotifications}from'./src/hooks/useNotifications';
import{setStoredAuth}from'./src/lib/auth-storage';
import{setAccessToken}from'./src/lib/auth-token';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const role=window.seedRole||'HallOwner';
const kind=role==='HallOwner'?'EVENT_REQUEST_HALL':role==='EventCoordinator'?'EVENT_REQUEST_DECORATION_GIFTS':'EVENT_REQUEST_PHOTOGRAPHY';
const service=kind==='EVENT_REQUEST_HALL'?'HALL':kind==='EVENT_REQUEST_DECORATION_GIFTS'?'DECORATION_GIFTS':'PHOTOGRAPHY';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const longName=window.seedLong?'محمد عبدالله بن أحمد بن سالم الغامدي الطويل جداً جداً للاختبار':'أحمد';
window.rows=[
  {id:id(1),type:kind,title:window.lang==='en'?'New event request':'طلب مناسبة جديد',
    body:window.lang==='en'
      ?('Seeker \"'+longName+'\" is looking for '+(service==='HALL'?'a hall':service==='DECORATION_GIFTS'?'decoration and gift shops':'photographers')+' on 2026-12-25 for زفاف.')
      :('الباحث \"'+longName+'\" يبحث عن '+(service==='HALL'?'صالة':service==='DECORATION_GIFTS'?'محلات تزيين وهدايا':'مصورين')+' في تاريخ \"2026-12-25\" بمناسبة \"زفاف\". انقر هنا للتواصل معه.'),
    createdAt:new Date().toISOString(),isRead:false,readAt:null,actionTarget:'Conversation',targetId:id(999),conversationId:id(999),
    payloadJson:JSON.stringify({eventRequestId:id(1001),seekerId:'s1',fullName:longName,eventDate:'2026-12-25',eventType:'WEDDING',serviceType:service})},
  {id:id(2),type:kind,title:window.lang==='en'?'New event request':'طلب مناسبة جديد',
    body:window.lang==='en'?'Second distinct event request':'طلب مناسبة ثانٍ مختلف',
    createdAt:new Date(Date.now()-3600000).toISOString(),isRead:true,readAt:new Date().toISOString(),actionTarget:'Conversation',targetId:id(998),conversationId:id(998),
    payloadJson:JSON.stringify({eventRequestId:id(1002),seekerId:'s2',fullName:'سارة',eventDate:'2026-12-28',eventType:'GRADUATION',serviceType:service})},
];
setAccessToken('shot-token');
setStoredAuth({token:'shot-token',user:{id:'u1',role}});
function App(){useNotifications();return <div className="mx-auto max-w-2xl p-4"><Feed/></div>}
createRoot(document.getElementById('root')).render(<App/>);
`,
    },
    bundle: true,
    write: false,
    platform: "browser",
    jsx: "automatic",
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_API_BASE_URL": '"http://127.0.0.1/api/v1"',
      "process.env.VERCEL_ENV": '""',
    },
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
          b.onResolve({ filter: /\.css$/ }, () => ({ path: "x.css", namespace: "css-stub" }));
          b.onLoad({ filter: /.*/, namespace: "css-stub" }, () => ({
            contents: "export default {}",
            loader: "js",
          }));
        },
      },
    ],
  })
).outputFiles[0].text;

const viewports = [
  { name: "320", width: 320, height: 900 },
  { name: "390", width: 390, height: 900 },
  { name: "768", width: 768, height: 1000 },
  { name: "1024", width: 1024, height: 1000 },
  { name: "1440", width: 1440, height: 1000 },
];
const roles = [
  { role: "HallOwner", tag: "hall" },
  { role: "EventCoordinator", tag: "coordinator" },
  { role: "Photographer", tag: "photographer" },
];

const browser = await chromium.launch({ channel: "chrome" });
const paths = [];

for (const lang of ["ar", "en"]) {
  for (const { role, tag } of roles) {
    for (const vp of viewports.filter((v) =>
      tag === "hall" || v.name === "390" || v.name === "1024",
    )) {
      const page = await browser.newPage({
        viewport: { width: vp.width, height: vp.height },
      });
      await page.addInitScript(() => {
        window.process = { env: { NODE_ENV: "production" } };
      });
      await page.route("**/*", (route) =>
        route.request().resourceType() === "document"
          ? route.fulfill({
              contentType: "text/html",
              body: "<html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'></head><body><div id='root'></div></body></html>",
            })
          : route.abort(),
      );
      await page.goto("http://localhost/");
      await page.addStyleTag({
        content: `body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#faf7f5;color:#3b2a24}
:root{--wesal-maroon:#8b4a52;--wesal-maroon-dark:#5a372d;--wesal-border:#e8ddd6;--wesal-cream:#faf7f5;--wesal-muted:#8a6a5d}`,
      });
      await page.addInitScript(
        ({ lang, role }) => {
          window.seedLang = lang;
          window.seedRole = role;
          window.seedLong = true;
        },
        { lang, role },
      );
      await page.addScriptTag({
        content: `window.process=window.process||{env:{NODE_ENV:"production"}};${js}`,
      });
      await page.waitForSelector('[data-testid="platform-notifications-feed"], [data-testid^="platform-notification-"]', {
        timeout: 15000,
      }).catch(() => {});
      await page.waitForTimeout(500);
      const file = path.join(outDir, `${tag}-${lang}-${vp.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      paths.push(file);
      await page.close();
    }
  }
}

await browser.close();
fs.writeFileSync(
  path.join(outDir, "manifest.json"),
  JSON.stringify({ outDir, count: paths.length, paths }, null, 2),
  "utf8",
);
console.log(JSON.stringify({ outDir, count: paths.length }, null, 2));
