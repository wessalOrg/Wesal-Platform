/**
 * INT-05 screenshots: Event Request context card via conversation-details mapping.
 * Run: node scripts/screenshot-event-request-int05.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-int05",
);
fs.mkdirSync(outDir, { recursive: true });

const mocks = {
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||'ar');`,
};

const bundle = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `import React from'react';import{createRoot}from'react-dom/client';
import Card from'./src/components/messages/EventRequestContextCard';
import{mapEventRequestContextFromConversationDetails}from'./src/lib/event-request-conversation-context';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const details={
  conversationId:'00000000-0000-0000-0000-00000000c001',
  eventRequestId:window.seedRequestId||'00000000-0000-0000-0000-00000000a001',
  eventRequestSeekerName:window.seedName||'أحمد',
  eventRequestDate:window.seedDate||'2026-12-25',
  eventRequestType:window.seedType||'GRADUATION',
  eventRequestTypeLabel:window.seedTypeLabel||'حفل تخرج',
  eventRequestService:window.seedService||'HALL',
};
const ctx=window.seedEmpty?null:mapEventRequestContextFromConversationDetails(details,details.conversationId,window.lang);
function App(){return <div className="mx-auto p-4 min-h-screen" style={{background:'#faf7f5',maxWidth:window.seedWidth||720}}>
  <div style={{background:'#fff',borderRadius:'1rem',padding:'0.75rem',border:'1px solid #e8ddd6'}}>
    <div style={{display:'flex',alignItems:'center',gap:'0.5rem',marginBottom:'0.75rem'}}>
      <strong style={{color:'#5a372d'}}>{window.seedPeer||'أحمد'}</strong>
      <span style={{color:'#8a6a5d',fontSize:'0.75rem'}}>{window.seedRoleLabel||'محادثة عميل'}</span>
    </div>
    {ctx?<Card context={ctx}/>:<p data-testid="no-event-request-context" style={{color:'#8a6a5d'}}>لا يوجد سياق طلب مناسبة</p>}
    {window.seedEmptyMessages?null:<div style={{marginTop:'1rem',display:'flex',justifyContent:'center'}}><span style={{background:'#eee',borderRadius:'999px',padding:'0.2rem 0.75rem',fontSize:'0.7rem'}}>اليوم</span></div>}
  </div>
</div>}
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

const shots = [
  {
    file: "hall-owner-ar-390.png",
    width: 390,
    service: "HALL",
    lang: "ar",
    roleLabel: "مالك قاعة",
  },
  {
    file: "coordinator-ar-390.png",
    width: 390,
    service: "DECORATION_GIFTS",
    lang: "ar",
    roleLabel: "منسق مناسبات",
  },
  {
    file: "photographer-ar-390.png",
    width: 390,
    service: "PHOTOGRAPHY",
    lang: "ar",
    roleLabel: "مصور",
  },
  {
    file: "seeker-ar-390.png",
    width: 390,
    service: "HALL",
    lang: "ar",
    roleLabel: "باحث",
  },
  {
    file: "empty-history-ar-390.png",
    width: 390,
    service: "HALL",
    lang: "ar",
    emptyMessages: true,
  },
  {
    file: "no-context-ar-390.png",
    width: 390,
    empty: true,
    lang: "ar",
  },
  {
    file: "updated-request-b-ar-390.png",
    width: 390,
    service: "PHOTOGRAPHY",
    lang: "ar",
    name: "سارة",
    type: "WEDDING",
    typeLabel: "زفاف",
    requestId: "00000000-0000-0000-0000-00000000b001",
    date: "2027-01-10",
  },
  {
    file: "hall-owner-en-720.png",
    width: 720,
    service: "HALL",
    lang: "en",
    roleLabel: "Hall owner",
    peer: "Ahmed",
  },
  {
    file: "desktop-ar-1280.png",
    width: 1280,
    service: "HALL",
    lang: "ar",
  },
  {
    file: "mobile-ar-320.png",
    width: 320,
    service: "PHOTOGRAPHY",
    lang: "ar",
  },
];

const browser = await chromium.launch({ channel: "chrome" });
for (const shot of shots) {
  const page = await browser.newPage({
    viewport: { width: shot.width, height: 844 },
  });
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: `<html lang='${shot.lang}' dir='${shot.lang === "ar" ? "rtl" : "ltr"}'><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>`,
        })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/messages");
  await page.evaluate((opts) => {
    Object.assign(window, {
      seedLang: opts.lang,
      seedService: opts.service,
      seedEmpty: opts.empty || false,
      seedEmptyMessages: opts.emptyMessages || false,
      seedRoleLabel: opts.roleLabel,
      seedPeer: opts.peer,
      seedName: opts.name,
      seedType: opts.type,
      seedTypeLabel: opts.typeLabel,
      seedRequestId: opts.requestId,
      seedDate: opts.date,
      seedWidth: opts.width,
    });
  }, shot);
  await page.addStyleTag({
    content: fs.readFileSync(
      path.resolve("src/components/messages/event-request-context-card.css"),
      "utf8",
    ),
  });
  await page.addStyleTag({
    content: `
      body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#faf7f5;color:#3b2a24}
      .event-request-context-card svg{display:block}
    `,
  });
  await page.addScriptTag({ content: bundle });
  if (shot.empty) {
    await page.waitForSelector('[data-testid="no-event-request-context"]');
  } else {
    await page.waitForSelector('[data-testid="event-request-context-card"]');
  }
  await page.screenshot({
    path: path.join(outDir, shot.file),
    fullPage: true,
  });
  await page.close();
}
await browser.close();
console.log("screenshots written to", outDir);
