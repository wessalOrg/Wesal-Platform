/**
 * Screenshots for Task 6 Event Request context card variants.
 * Run: node scripts/screenshot-event-request-context-card.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-task6",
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
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const contexts={
  HALL:{eventRequestId:'req-hall',seekerName:'أحمد محمد',eventDate:'2026-12-25',eventTypeLabel:'حفل تخرج',serviceType:'HALL'},
  DECORATION_GIFTS:{eventRequestId:'req-dec',seekerName:'أحمد محمد',eventDate:'2026-12-25',eventTypeLabel:'حفل تخرج',serviceType:'DECORATION_GIFTS'},
  PHOTOGRAPHY:{eventRequestId:'req-photo',seekerName:'أحمد محمد',eventDate:'2026-12-25',eventTypeLabel:'حفل تخرج',serviceType:'PHOTOGRAPHY'},
};
function App(){const ctx=contexts[window.seedService||'HALL'];return <div className="mx-auto max-w-md p-4 min-h-screen" style={{background:'#faf7f5'}}>
  <div style={{background:'#fff',borderRadius:'1rem',padding:'0.75rem',border:'1px solid #e8ddd6'}}>
    <div style={{display:'flex',alignItems:'center',gap:'0.5rem',marginBottom:'0.75rem'}}>
      <strong style={{color:'#5a372d'}}>أحمد محمد</strong>
      <span style={{color:'#8a6a5d',fontSize:'0.75rem'}}>محادثة عميل</span>
    </div>
    <Card context={ctx}/>
    <div style={{marginTop:'1rem',display:'flex',justifyContent:'center'}}><span style={{background:'#eee',borderRadius:'999px',padding:'0.2rem 0.75rem',fontSize:'0.7rem'}}>اليوم</span></div>
  </div>
</div>}
createRoot(document.getElementById('root')).render(<App/>);`,
    },
    bundle: true,
    write: false,
    platform: "browser",
    jsx: "automatic",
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

const variants = [
  { service: "HALL", file: "hall-owner-context-ar.png", title: "HallOwner" },
  { service: "DECORATION_GIFTS", file: "coordinator-context-ar.png", title: "Coordinator" },
  { service: "PHOTOGRAPHY", file: "photographer-context-ar.png", title: "Photographer" },
  { service: "HALL", file: "seeker-context-ar.png", title: "Seeker" },
];

const browser = await chromium.launch({ channel: "chrome" });
for (const variant of variants) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html lang='ar' dir='rtl'><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/messages");
  await page.evaluate((service) => {
    window.seedService = service;
    window.seedLang = "ar";
  }, variant.service);
  await page.addStyleTag({
    content: `
      body{margin:0;font-family:Tahoma,Arial,sans-serif;background:#faf7f5;color:#3b2a24}
      .event-request-context-card svg{display:block}
    `,
  });
  await page.addScriptTag({ content: bundle });
  await page.waitForSelector('[data-testid="event-request-context-card"]');
  await page.screenshot({
    path: path.join(outDir, variant.file),
    fullPage: true,
  });
  await page.close();
}
await browser.close();
console.log("screenshots written to", outDir);
