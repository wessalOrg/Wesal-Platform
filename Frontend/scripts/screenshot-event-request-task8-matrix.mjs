/**
 * Task 8 responsive matrix: 7 viewports × AR/EN for form + compact context card.
 * Run: node scripts/screenshot-event-request-task8-matrix.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-task8",
);
fs.mkdirSync(outDir, { recursive: true });

const eventRequestCss = fs.readFileSync(
  path.resolve("src/components/home/event-request/event-request.css"),
  "utf8",
);
const contextCardCss = fs.readFileSync(
  path.resolve("src/components/messages/event-request-context-card.css"),
  "utf8",
);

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
      if(state==="empty") return { eventTypes: [] };
      return structuredClone(getEventRequestConfigDevFixture(options.lang ?? (window.lang==="en"?"en":"ar")));
    }
    export function shouldUseEventRequestConfigDevFixture(){ return true; }
  `,
};

async function bundle(contents) {
  return (
    await build({
      stdin: { resolveDir: process.cwd(), loader: "tsx", contents },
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

const formBundle = await bundle(`
import React from'react';
import{createRoot}from'react-dom/client';
import EventRequestCard from'./src/components/home/event-request/EventRequestCard';
import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const submitter = window.seedAhmed
  ? async (snapshot) => {
      window.__ahmedSnapshot = snapshot;
      window.__ahmedCalls = (window.__ahmedCalls||0)+1;
      return { id:'ahmed-1', notifiedGroups:['hall','photography'] };
    }
  : undefined;
createRoot(document.getElementById('root')).render(
  <div style={{background:'#f7efe9',padding:'1rem',minHeight:'100vh'}}>
    <div style={{maxWidth:'62rem',margin:'0 auto'}}>
      {window.seedAhmed
        ? <div className="event-request-card"><div className="event-request-body"><EventRequestForm submitter={submitter}/></div></div>
        : <EventRequestCard/>}
    </div>
  </div>
);
`);

const contextBundle = await bundle(`
import React from'react';
import{createRoot}from'react-dom/client';
import Card from'./src/components/messages/EventRequestContextCard';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const ctx={
  eventRequestId:'req-1',
  seekerName: window.lang==='en'?'Ahmed':'أحمد',
  eventDate:'2026-12-25',
  eventTypeLabel: window.lang==='en'?'Graduation party':'حفل تخرج',
  serviceType: window.seedService||'HALL',
};
createRoot(document.getElementById('root')).render(
  <div style={{background:'#faf7f5',padding:'1rem',minHeight:'100vh',maxWidth: window.innerWidth>=768?'48rem':'24rem',margin:'0 auto'}}>
    <div style={{background:'#fff',borderRadius:'1rem',padding:'0.75rem',border:'1px solid #e8ddd6'}}>
      <Card context={ctx}/>
      <div style={{marginTop:'0.75rem'}}>
        <textarea style={{width:'100%',minHeight:'2.75rem',borderRadius:'0.75rem',border:'1px solid #e8ddd6',padding:'0.5rem'}} placeholder={window.lang==='en'?'Write a message':'اكتب رسالة'}/>
      </div>
    </div>
  </div>
);
`);

const tokens = `
:root{--wesal-maroon:#8b4a52;--wesal-maroon-dark:#5a372d;--wesal-pink:#f3e4e1;--wesal-pink-soft:#f7ebe7;--wesal-cream:#faf7f5;--wesal-white:#fff;--wesal-border:#e8ddd6;--wesal-text:#3b2a24;--wesal-muted:#8a6a5d;}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:var(--wesal-text)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
${eventRequestCss}
${contextCardCss}
`;

const viewports = [320, 390, 640, 768, 1024, 1280, 1440];
const langs = ["ar", "en"];
const browser = await chromium.launch({ channel: "chrome" });
const measurements = [];

async function open(page, js) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost/");
  await page.addStyleTag({ content: tokens });
  await page.addScriptTag({ content: js });
}

for (const lang of langs) {
  for (const width of viewports) {
    const page = await browser.newPage({ viewport: { width, height: 1200 } });
    await page.addInitScript(({ lang }) => {
      window.seedLang = lang;
      window.seedConfigState = "ready";
    }, { lang });
    await open(page, formBundle);
    await page.waitForSelector('[data-testid="event-request-type-grid"]');
    const metrics = await page.evaluate(() => {
      const form = document.querySelector('[data-testid="event-request-form"]');
      const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      const bodyOverflow = document.body.scrollWidth > document.body.clientWidth + 1;
      const formOverflow = form ? form.scrollWidth > form.clientWidth + 1 : false;
      return {
        docOverflow,
        bodyOverflow,
        formOverflow,
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      };
    });
    measurements.push({ surface: "form", lang, width, ...metrics });
    await page.screenshot({
      path: path.join(outDir, `form-${width}-${lang}.png`),
      fullPage: true,
    });
    await page.close();
  }
}

for (const lang of langs) {
  for (const width of viewports) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(({ lang }) => {
      window.seedLang = lang;
      window.seedService = "HALL";
    }, { lang });
    await open(page, contextBundle);
    await page.waitForSelector('[data-testid="event-request-context-card"]');
    const metrics = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="event-request-context-card"]');
      const composer = document.querySelector("textarea");
      const rect = card?.getBoundingClientRect();
      return {
        cardHeight: rect?.height ?? 0,
        composerVisible: Boolean(composer),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    measurements.push({ surface: "context", lang, width, ...metrics });
    await page.screenshot({
      path: path.join(outDir, `context-${width}-${lang}.png`),
      fullPage: true,
    });
    await page.close();
  }
}

// Ahmed UI scenario at 1024 AR
{
  const page = await browser.newPage({ viewport: { width: 1024, height: 1400 } });
  await page.addInitScript(() => {
    window.seedLang = "ar";
    window.seedConfigState = "ready";
    window.seedAhmed = true;
  });
  await open(page, formBundle);
  await page.waitForSelector('[data-testid="event-request-type-grid"]');
  await page.getByTestId("event-request-full-name").fill("أحمد");
  await page.getByTestId("event-request-date").click();
  await page.locator(".consult-date-day:not(.is-disabled)").filter({ hasText: /^25$/ }).first().click().catch(async () => {
    // Navigate months if needed — pick Today then accept future via validation path:
    await page.locator(".consult-date-actions button").last().click();
  });
  // Ensure a future ISO date via evaluate if calendar UI flaky in isolated harness
  const dateValue = await page.evaluate(() => {
    const trigger = document.querySelector('[data-testid="event-request-date"]');
    return trigger?.textContent?.trim() || "";
  });
  if (!dateValue || dateValue.includes("اختر")) {
    // Force through React by selecting type/services and setting date via typing is unavailable;
    // use programmatic change: click today then rely on minDate today being valid.
    await page.getByTestId("event-request-date").click();
    await page.getByRole("button", { name: /اليوم|Today/i }).click();
  }
  await page.getByTestId("event-request-type-GRADUATION").click();
  await page.getByTestId("event-request-service-hall-yes").click();
  await page.getByTestId("event-request-service-decoration_gifts-no").click();
  await page.getByTestId("event-request-service-photography-yes").click();
  await page.waitForFunction(() =>
    document.querySelector('[data-testid="event-request-form"]')?.getAttribute("data-ready") === "true",
  );
  await page.getByTestId("event-request-submit").click();
  await page.waitForSelector('[data-testid="event-request-success"]');
  const successText = await page.locator('[data-testid="event-request-success"]').innerText();
  const snapshot = await page.evaluate(() => window.__ahmedSnapshot);
  const calls = await page.evaluate(() => window.__ahmedCalls);
  fs.writeFileSync(
    path.join(outDir, "ahmed-scenario.json"),
    JSON.stringify({ successText, snapshot, calls }, null, 2),
    "utf8",
  );
  await page.screenshot({
    path: path.join(outDir, "ahmed-success-1024-ar.png"),
    fullPage: true,
  });
  await page.close();
}

// Representative states
for (const state of ["loading", "empty", "error"]) {
  for (const lang of langs) {
    const page = await browser.newPage({ viewport: { width: 768, height: 1000 } });
    await page.addInitScript(({ lang, state }) => {
      window.seedLang = lang;
      window.seedConfigState = state;
    }, { lang, state });
    await open(page, formBundle);
    const testId =
      state === "loading"
        ? "event-request-config-loading"
        : state === "empty"
          ? "event-request-config-empty"
          : "event-request-config-error";
    await page.waitForSelector(`[data-testid="${testId}"]`);
    await page.screenshot({
      path: path.join(outDir, `form-${state}-768-${lang}.png`),
      fullPage: true,
    });
    await page.close();
  }
}

await browser.close();

const overflowHits = measurements.filter(
  (m) => m.docOverflow || m.bodyOverflow || m.formOverflow || m.overflow,
);
fs.writeFileSync(
  path.join(outDir, "responsive-measurements.json"),
  JSON.stringify({ measurements, overflowHits }, null, 2),
  "utf8",
);
if (overflowHits.length) {
  console.error("OVERFLOW DETECTED", overflowHits);
  process.exitCode = 1;
} else {
  console.log("screenshot-event-request-task8-matrix: ok");
  console.log(
    JSON.stringify({
      formShots: viewports.length * langs.length,
      contextShots: viewports.length * langs.length,
      overflowHits: 0,
    }),
  );
}
