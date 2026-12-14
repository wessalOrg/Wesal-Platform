/**
 * INT-07 responsive matrix for Event Request form + context card (AR/EN).
 * Run: node scripts/screenshot-event-request-int07-responsive.mjs
 * Measures document scrollWidth vs clientWidth; does not redesign components.
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-int07",
);
fs.mkdirSync(outDir, { recursive: true });

const widths = [320, 390, 640, 768, 1024, 1280, 1440];
const langs = ["ar", "en"];

const formCss = fs.readFileSync(
  path.resolve("src/components/home/event-request/event-request.css"),
  "utf8",
);
const cardCss = fs.readFileSync(
  path.resolve("src/components/messages/event-request-context-card.css"),
  "utf8",
);

const mocks = {
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||'ar');`,
  "@/components/auth/AuthProvider": `export function useAuth(){return{session:{isAuthenticated:true,role:'RegisteredUser',userName:'Ahmed'},status:'ready',isLoggingOut:false,refreshSession:async()=>{},logout:async()=>{},applyIdentity:()=>{},applyLocalSession:()=>{}};} export function AuthProvider({children}){return children;}`,
  "@/hooks/useAuthenticatedRequestScope": `export function useAuthenticatedRequestScope(){return{account:'u',scope:{},isCurrent:()=>true};}`,
};

const formBundle = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `import React from'react';import{createRoot}from'react-dom/client';
import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
import EventRequestContextCard from'./src/components/messages/EventRequestContextCard';
import{mapEventRequestContextFromConversationDetails}from'./src/lib/event-request-conversation-context';
window.lang=window.seedLang||'ar';
document.documentElement.dir=window.lang==='ar'?'rtl':'ltr';
document.documentElement.lang=window.lang;
const details={
  conversationId:'00000000-0000-0000-0000-00000000c001',
  eventRequestId:'00000000-0000-0000-0000-00000000a001',
  eventRequestSeekerName:window.seedName||'أحمد محمد عبد الرحمن الطويل جداً للتحقق من الالتفاف',
  eventRequestDate:'2026-12-25',
  eventRequestType:'GRADUATION',
  eventRequestTypeLabel:'حفل تخرج',
  eventRequestService:'HALL',
};
const ctx=mapEventRequestContextFromConversationDetails(details,details.conversationId,window.lang);
createRoot(document.getElementById('root')).render(
  <div data-testid="int07-responsive" style={{padding:12,maxWidth:'100%'}}>
    <div data-testid="form-wrap"><EventRequestForm submitter={async()=>({id:'x',createdAt:new Date().toISOString(),eventTypeLabel:'حفل تخرج',notifiedGroups:['hall']})}/></div>
    <div data-testid="card-wrap" style={{marginTop:16}}>{ctx?<EventRequestContextCard context={ctx}/>:null}</div>
  </div>
);`,
    },
    bundle: true,
    write: false,
    platform: "browser",
    jsx: "automatic",
    loader: { ".css": "empty" },
    define: {
      "process.env.NODE_ENV": '"development"',
      "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE": '"1"',
      "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK": '""',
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
        },
      },
    ],
  })
).outputFiles[0].text;

const findings = [];
const browser = await chromium.launch({ channel: "chrome" });
for (const lang of langs) {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route("**/*", (route) =>
      route.request().resourceType() === "document"
        ? route.fulfill({
            contentType: "text/html",
            body: `<html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div></body></html>`,
          })
        : route.abort(),
    );
    await page.goto("http://localhost:3000/");
    await page.evaluate(
      ({ lang, name }) => {
        window.seedLang = lang;
        window.lang = lang;
        window.seedName =
          lang === "en"
            ? "Ahmed Mohammed Abdurrahman Long Name Wrapping Check"
            : name;
      },
      {
        lang,
        name: "أحمد محمد عبد الرحمن الطويل جداً للتحقق من الالتفاف",
      },
    );
    await page.addStyleTag({ content: formCss + "\n" + cardCss });
    await page.addStyleTag({
      content: "body{margin:0;font-family:Tahoma,Arial,sans-serif;overflow-x:auto}",
    });
    await page.addScriptTag({ content: formBundle });
    await page.waitForSelector('[data-testid="event-request-form"]');
    await page.waitForSelector('[data-testid="event-request-context-card"]');
    const metrics = await page.evaluate(() => {
      const doc = document.documentElement;
      const form = document.querySelector('[data-testid="form-wrap"]');
      const card = document.querySelector('[data-testid="card-wrap"]');
      const overflow = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          scrollWidth: Math.round(el.scrollWidth),
          clientWidth: Math.round(el.clientWidth),
          overflowX: el.scrollWidth > el.clientWidth + 1,
          width: Math.round(r.width),
        };
      };
      return {
        documentOverflowX: doc.scrollWidth > doc.clientWidth + 1,
        documentScrollWidth: doc.scrollWidth,
        documentClientWidth: doc.clientWidth,
        form: overflow(form),
        card: overflow(card),
      };
    });
    const file = `int07-${lang}-${width}.png`;
    await page.screenshot({ path: path.join(outDir, file), fullPage: true });
    findings.push({
      width,
      lang,
      file,
      formOverflow: Boolean(metrics.form?.overflowX),
      contextOverflow: Boolean(metrics.card?.overflowX),
      documentOverflow: metrics.documentOverflowX,
      metrics,
    });
    await page.close();
  }
}
await browser.close();
fs.writeFileSync(
  path.join(outDir, "responsive-findings.json"),
  JSON.stringify(findings, null, 2),
  "utf8",
);
console.log("screenshot-event-request-int07-responsive: ok", outDir);
console.log(
  JSON.stringify({
    cases: findings.length,
    overflowCases: findings.filter(
      (f) => f.formOverflow || f.contextOverflow || f.documentOverflow,
    ).length,
  }),
);
