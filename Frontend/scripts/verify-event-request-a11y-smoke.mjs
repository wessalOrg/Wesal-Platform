/**
 * Task 8 keyboard/focus smoke for Event Request form (fixture mocks).
 * Not a full WCAG audit. Run: node scripts/verify-event-request-a11y-smoke.mjs
 */
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const eventRequestCss = fs.readFileSync(
  path.resolve("src/components/home/event-request/event-request.css"),
  "utf8",
);

const mocks = {
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||'ar');`,
  "next/image": `export default function Image(){return null}`,
  "@/components/auth/AuthProvider": `
    export function useAuth(){
      return { session:{isAuthenticated:false,role:null,userName:null}, status:"ready", isLoggingOut:false, refreshSession:async()=>{}, logout:async()=>{}, applyIdentity:()=>{}, applyLocalSession:()=>{} };
    }
    export function AuthProvider({children}){ return children; }
  `,
  "@/hooks/useAuthenticatedRequestScope": `
    export function useAuthenticatedRequestScope(){
      return { account:null, scope:{}, isCurrent:()=>true };
    }
  `,
  "@/services/event-request-config": `
    import { getEventRequestConfigDevFixture } from "@/lib/event-request-config-fixture";
    export class EventRequestConfigUnavailableError extends Error {}
    export class EventRequestConfigMalformedError extends Error {}
    export async function fetchEventRequestConfig(options={}){
      return structuredClone(getEventRequestConfigDevFixture(options.lang ?? 'ar'));
    }
    export function shouldUseEventRequestConfigDevFixture(){ return true; }
  `,
};

const js = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
        import React from'react';
        import{createRoot}from'react-dom/client';
        import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
        window.lang='ar';
        document.documentElement.dir='rtl';
        createRoot(document.getElementById('root')).render(<EventRequestForm submitter={async (s)=>({id:'1',notifiedGroups:['hall']})}/>);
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
          b.onLoad({ filter: /.*/, namespace: "css-stub" }, () => ({ contents: "export default {}", loader: "js" }));
        },
      },
    ],
  })
).outputFiles[0].text;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1024, height: 1200 } });
await page.route("**/*", (route) =>
  route.request().resourceType() === "document"
    ? route.fulfill({
        contentType: "text/html",
        body: "<html lang='ar' dir='rtl'><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>",
      })
    : route.abort(),
);
await page.addInitScript(() => {
  window.process = window.process || { env: { NODE_ENV: "production" } };
});
await page.goto("http://localhost/");
await page.addStyleTag({
  content: `:root{--wesal-maroon:#8b4a52;--wesal-maroon-dark:#5a372d;--wesal-pink:#f3e4e1;--wesal-pink-soft:#f7ebe7;--wesal-cream:#faf7f5;--wesal-white:#fff;--wesal-border:#e8ddd6;--wesal-text:#3b2a24;--wesal-muted:#8a6a5d}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}${eventRequestCss}`,
});
await page.addScriptTag({
  content: `window.process=window.process||{env:{NODE_ENV:"production"}};${js}`,
});
await page.waitForSelector('[data-testid="event-request-type-grid"]');

// Required semantics
assert.equal(await page.getByTestId("event-request-full-name").getAttribute("aria-required"), "true");
assert.equal(await page.getByTestId("event-request-type-grid").getAttribute("aria-required"), "true");

// Tab reaches name then date
await page.keyboard.press("Tab");
// Focus may land on browser chrome first in some hosts; click then tab cycle inside form
await page.getByTestId("event-request-full-name").focus();
assert.equal(await page.evaluate(() => document.activeElement?.id), "event-request-full-name");
await page.keyboard.press("Tab");
assert.equal(await page.evaluate(() => document.activeElement?.id), "event-request-date");

// Type radiogroup arrow keys
await page.getByTestId("event-request-type-GRADUATION").focus();
await page.keyboard.press("ArrowLeft");
const checked = await page.locator('[data-testid^="event-request-type-"][aria-checked="true"]').count();
assert.equal(checked, 1);

await page.getByTestId("event-request-type-GRADUATION").click();
await page.waitForSelector('[data-testid="event-request-services"]');

// Yes/No arrow navigation
await page.getByTestId("event-request-service-hall-yes").focus();
await page.keyboard.press("ArrowLeft");
assert.equal(
  await page.getByTestId("event-request-service-hall-no").getAttribute("aria-checked"),
  "true",
);

// Fill valid and submit → focus moves to new-request
await page.getByTestId("event-request-full-name").fill("أحمد");
await page.getByTestId("event-request-date").click();
await page.getByRole("button", { name: /اليوم|Today/i }).click();
await page.getByTestId("event-request-service-hall-yes").click();
await page.getByTestId("event-request-service-decoration_gifts-no").click();
await page.getByTestId("event-request-service-photography-no").click();
await page.waitForFunction(() =>
  document.querySelector('[data-testid="event-request-form"]')?.getAttribute("data-ready") === "true",
);
await page.getByTestId("event-request-submit").click();
await page.waitForSelector('[data-testid="event-request-success"]');
assert.equal(
  await page.evaluate(() => document.activeElement?.getAttribute("data-testid")),
  "event-request-new-request",
);
await page.getByTestId("event-request-new-request").click();
await page.waitForSelector('[data-testid="event-request-full-name"]');
assert.equal(await page.evaluate(() => document.activeElement?.id), "event-request-full-name");

await browser.close();
console.log("verify-event-request-a11y-smoke: ok");
