/**
 * INT-03 error-state screenshots (controlled injectable errors).
 * Run: node scripts/screenshot-event-request-int03.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-int03",
);
fs.mkdirSync(outDir, { recursive: true });

const eventRequestCss = fs.readFileSync(
  path.resolve("src/components/home/event-request/event-request.css"),
  "utf8",
);

const mocks = {
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||window.seedLang||'ar');`,
  "@/components/auth/AuthProvider": `
    export function useAuth(){
      return { session:{isAuthenticated:true,role:"RegisteredUser",userName:"أحمد"}, status:"ready", isLoggingOut:false, refreshSession:async()=>{}, logout:async()=>{}, applyIdentity:()=>{}, applyLocalSession:()=>{} };
    }
    export function AuthProvider({children}){ return children; }
  `,
  "@/hooks/useAuthenticatedRequestScope": `
    export function useAuthenticatedRequestScope(){ return { account:"user-1", scope:{}, isCurrent:()=>true }; }
  `,
  "@/services/event-request-config": `
    import { getEventRequestConfigDevFixture } from "@/lib/event-request-config-fixture";
    export class EventRequestConfigUnavailableError extends Error {}
    export class EventRequestConfigMalformedError extends Error {}
    export async function fetchEventRequestConfig(options={}){
      return structuredClone(getEventRequestConfigDevFixture(options.lang ?? (window.seedLang==="en"?"en":"ar")));
    }
    export function shouldUseEventRequestConfigDevFixture(){ return true; }
  `,
};

async function bundle(mode) {
  return (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `
import React from'react';
import{createRoot}from'react-dom/client';
import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
import { ApiError } from'./src/lib/api-error';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const mode=${JSON.stringify(mode)};
const submitter = async (snapshot) => {
  await new Promise((r)=>setTimeout(r,200));
  if(mode==='fields') throw new ApiError('Validation failed',400,{FullName:['الاسم مطلوب.'],EventDate:['تاريخ'],NeedsHall:['x']});
  if(mode==='duplicate') throw new ApiError('conflict',409,{},{code:'Conflict',detail:'تم إرسال طلب مطابق مؤخراً.'});
  if(mode==='rate') throw new ApiError('Too many requests',429,{},{code:'TooManyRequests'});
  if(mode==='auth') throw new ApiError('auth',401,{},{code:'Unauthorized'});
  if(mode==='forbidden') throw new ApiError('forbid',403,{},{code:'Forbidden'});
  if(mode==='server') throw new ApiError('boom',500);
  if(mode==='unconfirmed') throw new ApiError('net',undefined);
  if(mode==='recover'){
    if(!window.__fixed){ window.__fixed=true; throw new ApiError('Validation failed',400,{FullName:['bad']}); }
    return { id:'ok-1', createdAt:new Date().toISOString(), eventTypeLabel:snapshot.eventTypeLabel, notifiedGroups:['hall','photography'] };
  }
  return { id:'ok', createdAt:new Date().toISOString(), eventTypeLabel:snapshot.eventTypeLabel, notifiedGroups:['hall','photography'] };
};
createRoot(document.getElementById('root')).render(
  <div style={{background:'#f7efe9',padding:'1rem',minHeight:'100vh'}}>
    <div style={{maxWidth:'42rem',margin:'0 auto'}} className="event-request-card">
      <div className="event-request-body"><EventRequestForm submitter={submitter}/></div>
    </div>
  </div>
);
`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: {
        "process.env.NODE_ENV": '"production"',
        "process.env.NEXT_PUBLIC_API_BASE_URL": '"http://127.0.0.1/api/v1"',
        "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK": '""',
        "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE": '""',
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
}

const tokens = `
:root{--wesal-maroon:#8b4a52;--wesal-maroon-dark:#5a372d;--wesal-pink:#f3e4e1;--wesal-pink-soft:#f7ebe7;--wesal-cream:#faf7f5;--wesal-white:#fff;--wesal-border:#e8ddd6;--wesal-text:#3b2a24;--wesal-muted:#8a6a5d;}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:var(--wesal-text)}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
${eventRequestCss}
`;

async function open(page, js) {
  await page.addInitScript(() => {
    window.process = window.process || { env: { NODE_ENV: "production" } };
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
  await page.addStyleTag({ content: tokens });
  await page.addScriptTag({
    content: `window.process=window.process||{env:{NODE_ENV:"production"}};${js}`,
  });
}

async function fillReady(page) {
  await page.getByTestId("event-request-full-name").fill("أحمد");
  await page.getByTestId("event-request-date").click();
  await page.getByRole("button", { name: /اليوم|Today/i }).click().catch(() => {});
  await page.getByTestId("event-request-type-GRADUATION").click();
  await page.getByTestId("event-request-service-hall-yes").click();
  await page.getByTestId("event-request-service-decoration_gifts-no").click();
  await page.getByTestId("event-request-service-photography-yes").click();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="event-request-form"]')?.getAttribute("data-ready") ===
      "true",
  );
}

const scenarios = [
  "fields",
  "duplicate",
  "rate",
  "auth",
  "forbidden",
  "server",
  "unconfirmed",
  "recover",
];
const viewports = [
  { name: "320", width: 320, height: 900 },
  { name: "390", width: 390, height: 900 },
  { name: "768", width: 768, height: 1000 },
  { name: "1024", width: 1024, height: 1000 },
  { name: "1440", width: 1440, height: 1000 },
];

const bundles = Object.fromEntries(
  await Promise.all(scenarios.map(async (mode) => [mode, await bundle(mode)])),
);

const browser = await chromium.launch({ channel: "chrome" });
const paths = [];

for (const lang of ["ar", "en"]) {
  for (const mode of scenarios) {
    // Representative widths: all scenarios at 390 + 1024; recover also at 320/768/1440
    const widths =
      mode === "recover" || mode === "fields" || mode === "unconfirmed"
        ? viewports
        : viewports.filter((v) => v.name === "390" || v.name === "1024");

    for (const vp of widths) {
      const page = await browser.newPage({
        viewport: { width: vp.width, height: vp.height },
      });
      await page.addInitScript(({ lang }) => {
        window.seedLang = lang;
        window.__fixed = false;
      }, { lang });
      await open(page, bundles[mode]);
      await page.waitForSelector('[data-testid="event-request-form"]');
      await fillReady(page);
      await page.getByTestId("event-request-submit").click();

      if (mode === "recover") {
        await page.waitForSelector("#event-request-full-name-error, [data-submit-status='error']");
        await page.getByTestId("event-request-full-name").fill("أحمد محمد");
        await page.getByTestId("event-request-submit").click();
        await page.waitForSelector('[data-testid="event-request-success"]');
      } else if (mode === "fields") {
        await page.waitForSelector("#event-request-full-name-error, [data-submit-status='error']");
      } else {
        await page.waitForSelector('[data-testid="event-request-submit-error"], [data-submit-status="error"]');
      }

      const file = path.join(outDir, `${mode}-${lang}-${vp.name}.png`);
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
