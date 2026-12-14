/**
 * INT-02 screenshots: ready / submitting / success / error × AR/EN × mobile/desktop.
 * Controlled injectable submitter only. Run: node scripts/screenshot-event-request-int02.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-int02",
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
    export function useAuthenticatedRequestScope(){
      return { account:"user-1", scope:{}, isCurrent:()=>true };
    }
  `,
  "@/services/event-request-config": `
    import { getEventRequestConfigDevFixture } from "@/lib/event-request-config-fixture";
    export class EventRequestConfigUnavailableError extends Error {
      constructor(message="unavailable"){super(message);this.name="EventRequestConfigUnavailableError";this.code="EVENT_REQUEST_CONFIG_UNAVAILABLE";}
    }
    export class EventRequestConfigMalformedError extends Error {
      constructor(message="malformed"){super(message);this.name="EventRequestConfigMalformedError";this.code="EVENT_REQUEST_CONFIG_MALFORMED";}
    }
    export async function fetchEventRequestConfig(options={}){
      return structuredClone(getEventRequestConfigDevFixture(options.lang ?? (window.lang==="en"||window.seedLang==="en"?"en":"ar")));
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

function formBundleFor(mode) {
  return bundle(`
import React from'react';
import{createRoot}from'react-dom/client';
import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const mode=${JSON.stringify(mode)};
const submitter = async (snapshot) => {
  if (mode === "slow") await new Promise((r) => setTimeout(r, 120000));
  if (mode === "error") {
    const { ApiError } = await import("./src/lib/api-error");
    throw new ApiError("Too many requests", 429);
  }
  await new Promise((r) => setTimeout(r, 350));
  return {
    id: "shot-1",
    createdAt: new Date().toISOString(),
    eventTypeLabel: snapshot.eventTypeLabel,
    notifiedGroups: ["hall", "photography"],
  };
};
createRoot(document.getElementById('root')).render(
  <div style={{background:'#f7efe9',padding:'1rem',minHeight:'100vh'}}>
    <div style={{maxWidth:'42rem',margin:'0 auto'}} className="event-request-card">
      <div className="event-request-body">
        <EventRequestForm submitter={submitter}/>
      </div>
    </div>
  </div>
);
`);
}

const tokens = `
:root{--wesal-maroon:#8b4a52;--wesal-maroon-dark:#5a372d;--wesal-pink:#f3e4e1;--wesal-pink-soft:#f7ebe7;--wesal-cream:#faf7f5;--wesal-white:#fff;--wesal-border:#e8ddd6;--wesal-text:#3b2a24;--wesal-muted:#8a6a5d;}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:var(--wesal-text)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
${eventRequestCss}
`;

async function open(page, js) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.addInitScript(() => {
    window.process = window.process || { env: { NODE_ENV: "production" } };
  });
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

const bundles = {
  success: await formBundleFor("success"),
  slow: await formBundleFor("slow"),
  error: await formBundleFor("error"),
};

const viewports = [
  { name: "mobile", width: 390, height: 900 },
  { name: "desktop", width: 1280, height: 1000 },
];
const langs = ["ar", "en"];
const browser = await chromium.launch({ channel: "chrome" });
const paths = [];

for (const lang of langs) {
  for (const vp of viewports) {
    // Ready
    {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.addInitScript(({ lang }) => {
        window.seedLang = lang;
      }, { lang });
      await open(page, bundles.success);
      await page.waitForSelector('[data-testid="event-request-form"]');
      await fillReady(page);
      const file = path.join(outDir, `ready-${lang}-${vp.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      paths.push(file);
      await page.close();
    }

    // Submitting
    {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.addInitScript(({ lang }) => {
        window.seedLang = lang;
      }, { lang });
      await open(page, bundles.slow);
      await page.waitForSelector('[data-testid="event-request-form"]');
      await fillReady(page);
      await page.getByTestId("event-request-submit").click();
      await page.waitForSelector('[data-submit-status="submitting"]');
      const file = path.join(outDir, `submitting-${lang}-${vp.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      paths.push(file);
      await page.close();
    }

    // Success
    {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.addInitScript(({ lang }) => {
        window.seedLang = lang;
      }, { lang });
      await open(page, bundles.success);
      await page.waitForSelector('[data-testid="event-request-form"]');
      await fillReady(page);
      await page.getByTestId("event-request-submit").click();
      await page.waitForSelector('[data-testid="event-request-success"]');
      const file = path.join(outDir, `success-${lang}-${vp.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      paths.push(file);
      await page.close();
    }

    // Error
    {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.addInitScript(({ lang }) => {
        window.seedLang = lang;
      }, { lang });
      await open(page, bundles.error);
      await page.waitForSelector('[data-testid="event-request-form"]');
      await fillReady(page);
      await page.getByTestId("event-request-submit").click();
      await page.waitForSelector('[data-submit-status="error"]');
      const file = path.join(outDir, `error-${lang}-${vp.name}.png`);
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
