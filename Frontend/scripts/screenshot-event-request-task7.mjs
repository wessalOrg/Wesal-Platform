/**
 * Task 7 screenshots: compact context card + form responsive/states (fixtures only).
 * Run: node scripts/screenshot-event-request-task7.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-task7",
);
fs.mkdirSync(outDir, { recursive: true });

const cssPath = path.resolve("src/components/home/event-request/event-request.css");
const contextCssPath = path.resolve(
  "src/components/messages/event-request-context-card.css",
);
const eventRequestCss = fs.readFileSync(cssPath, "utf8");
const contextCardCss = fs.readFileSync(contextCssPath, "utf8");

const mocks = {
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||'ar');`,
  "next/image": `export default function Image(props){return <img src={typeof props.src==='string'?props.src:(props.src?.src||'')} alt={props.alt||''} style={{objectFit:'cover',width:'100%',height:'100%',position:'absolute',inset:0}}/>}`,
  "@/services/event-request-config": `
    import { getEventRequestConfigDevFixture } from "@/lib/event-request-config-fixture";
    export class EventRequestConfigUnavailableError extends Error {
      constructor(message="unavailable"){super(message);this.name="EventRequestConfigUnavailableError";this.code="EVENT_REQUEST_CONFIG_UNAVAILABLE";}
    }
    export async function fetchEventRequestConfig(options={}){
      const state = window.seedConfigState || "ready";
      if(state==="loading") return new Promise(()=>{});
      if(state==="error") throw new Error("fixture network error");
      if(state==="unavailable") throw new EventRequestConfigUnavailableError();
      if(state==="empty") return { eventTypes: [] };
      return structuredClone(getEventRequestConfigDevFixture(options.lang ?? (window.lang==="en"?"en":"ar")));
    }
    export function shouldUseEventRequestConfigDevFixture(){ return true; }
  `,
};

async function bundle(entryContents) {
  return (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: entryContents,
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
            b.onResolve({ filter: /\.css$/ }, (args) => ({
              path: args.path,
              namespace: "css-stub",
            }));
            b.onLoad({ filter: /.*/, namespace: "css-stub" }, () => ({
              contents: "export default {}",
              loader: "js",
            }));
          },
        },
      ],
    })
  ).outputFiles[0].text;
}

const contextBundle = await bundle(`
import React from'react';
import{createRoot}from'react-dom/client';
import Card from'./src/components/messages/EventRequestContextCard';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const ctx={
  eventRequestId:'req-hall',
  seekerName: window.lang==='en' ? 'Ahmad Mohamed' : 'أحمد محمد',
  eventDate:'2026-12-25',
  eventTypeLabel: window.lang==='en' ? 'Graduation party' : 'حفل تخرج',
  serviceType: window.seedService||'HALL',
};
function App(){
  return (
    <div className="mx-auto p-4 min-h-screen" style={{background:'#faf7f5',maxWidth: window.seedWide ? '48rem' : '24rem'}}>
      <div style={{background:'#fff',borderRadius:'1rem',padding:'0.75rem',border:'1px solid #e8ddd6'}}>
        <div style={{display:'flex',alignItems:'center',gap:'0.5rem',marginBottom:'0.5rem'}}>
          <strong style={{color:'#5a372d'}}>{ctx.seekerName}</strong>
          <span style={{color:'#8a6a5d',fontSize:'0.75rem'}}>{window.lang==='en'?'Customer chat':'محادثة عميل'}</span>
        </div>
        <Card context={ctx}/>
        <div style={{marginTop:'0.75rem',height:'4rem',borderRadius:'0.75rem',background:'#f3ebe7'}} />
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<App/>);
`);

const formBundle = await bundle(`
import React from'react';
import{createRoot}from'react-dom/client';
import EventRequestCard from'./src/components/home/event-request/EventRequestCard';

window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;

createRoot(document.getElementById('root')).render(
  <div style={{background:'#f7efe9',padding:'1rem',minHeight:'100vh'}}>
    <div style={{maxWidth:'62rem',margin:'0 auto'}}>
      <EventRequestCard/>
    </div>
  </div>
);
`);

const tokens = `
:root{
  --wesal-maroon:#8b4a52;--wesal-maroon-dark:#5a372d;--wesal-pink:#f3e4e1;
  --wesal-pink-soft:#f7ebe7;--wesal-cream:#faf7f5;--wesal-white:#fff;
  --wesal-border:#e8ddd6;--wesal-text:#3b2a24;--wesal-muted:#8a6a5d;
}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:var(--wesal-text)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
${eventRequestCss}
${contextCardCss}
`;

const browser = await chromium.launch({ channel: "chrome" });

async function shoot(page, file) {
  await page.screenshot({ path: path.join(outDir, file), fullPage: true });
}

async function openIsolated(page, js) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost/");
  await page.addStyleTag({ content: tokens });
  await page.addScriptTag({ content: js });
}

// Compact context card — mobile + desktop, AR/EN
for (const spec of [
  { file: "context-compact-390-ar.png", width: 390, lang: "ar", wide: false },
  { file: "context-compact-1280-ar.png", width: 1280, lang: "ar", wide: true },
  { file: "context-compact-390-en.png", width: 390, lang: "en", wide: false },
  { file: "context-compact-1280-en.png", width: 1280, lang: "en", wide: true },
]) {
  const page = await browser.newPage({ viewport: { width: spec.width, height: 900 } });
  await page.addInitScript(({ lang, wide }) => {
    window.seedLang = lang;
    window.seedWide = wide;
    window.seedService = "HALL";
  }, { lang: spec.lang, wide: spec.wide });
  await openIsolated(page, contextBundle);
  await page.waitForSelector('[data-testid="event-request-context-card"]');
  await shoot(page, spec.file);
  await page.close();
}

// Form responsive + states
const formShots = [
  { file: "form-ready-320-ar.png", width: 320, lang: "ar", state: "ready" },
  { file: "form-ready-390-ar.png", width: 390, lang: "ar", state: "ready" },
  { file: "form-ready-768-ar.png", width: 768, lang: "ar", state: "ready" },
  { file: "form-ready-1024-ar.png", width: 1024, lang: "ar", state: "ready" },
  { file: "form-ready-1280-ar.png", width: 1280, lang: "ar", state: "ready" },
  { file: "form-ready-1440-en.png", width: 1440, lang: "en", state: "ready" },
  { file: "form-loading-768-ar.png", width: 768, lang: "ar", state: "loading" },
  { file: "form-empty-768-ar.png", width: 768, lang: "ar", state: "empty" },
  { file: "form-error-768-ar.png", width: 768, lang: "ar", state: "error" },
];

for (const spec of formShots) {
  const page = await browser.newPage({ viewport: { width: spec.width, height: 1100 } });
  await page.addInitScript(({ lang, state }) => {
    window.seedLang = lang;
    window.seedConfigState = state;
  }, { lang: spec.lang, state: spec.state });
  await openIsolated(page, formBundle);
  if (spec.state === "loading") {
    await page.waitForSelector('[data-testid="event-request-config-loading"]');
  } else if (spec.state === "empty") {
    await page.waitForSelector('[data-testid="event-request-config-empty"]');
  } else if (spec.state === "error") {
    await page.waitForSelector('[data-testid="event-request-config-error"]');
  } else {
    await page.waitForSelector('[data-testid="event-request-type-grid"]');
  }
  await shoot(page, spec.file);
  await page.close();
}

// Filled questions layout at mid width (form column cramped scenario)
{
  const page = await browser.newPage({ viewport: { width: 1024, height: 1200 } });
  await page.addInitScript(() => {
    window.seedLang = "ar";
    window.seedConfigState = "ready";
  });
  await openIsolated(page, formBundle);
  await page.waitForSelector('[data-testid="event-request-type-grid"]');
  await page.getByTestId("event-request-type-GRADUATION").click();
  await page.waitForSelector('[data-testid="event-request-services"]');
  await shoot(page, "form-questions-1024-ar.png");
  await page.close();
}

await browser.close();
console.log("Task 7 screenshots written to", outDir);
