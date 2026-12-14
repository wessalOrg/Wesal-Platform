/**
 * INT-01 screenshots: configuration via mapped API payload (HTTP mock), not production calls.
 * Run: node scripts/screenshot-event-request-int01.mjs
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(
  "C:/Users/AA/.cursor/projects/d-Front-end-Wesal-Wesal-Platform/assets/event-request-int01",
);
fs.mkdirSync(outDir, { recursive: true });

const eventRequestCss = fs.readFileSync(
  path.resolve("src/components/home/event-request/event-request.css"),
  "utf8",
);

const mocks = {
  "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>window.lang||'ar');`,
  "next/image": `export default function Image(){return null}`,
  "@/lib/api-error": `
    export class ApiError extends Error {
      constructor(message, status, fieldErrors = {}, extra = {}) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.fieldErrors = fieldErrors;
        Object.assign(this, extra);
      }
    }
  `,
  "@/lib/api": `
    import { ApiError } from "@/lib/api-error";
    import { getEventRequestConfigurationApiFixturePayload } from "@/lib/event-request-config-fixture";
    const api = {
      async get(url) {
        window.__configGets = (window.__configGets || 0) + 1;
        window.__lastConfigUrl = url;
        const state = window.seedConfigState || "ready";
        if (state === "loading") return new Promise(() => {});
        if (state === "error") {
          throw new ApiError("Could not load", 503);
        }
        if (state === "empty") return { data: [] };
        if (state === "malformed") return { data: [{ value: "GRADUATION" }] };
        return { data: getEventRequestConfigurationApiFixturePayload() };
      },
    };
    export default api;
    export function apiOrigin(){ return "http://localhost"; }
  `,
};

// Force real API path (disable fixture env) inside the bundle.
const formBundle = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import EventRequestCard from "./src/components/home/event-request/EventRequestCard";
        window.lang = window.seedLang || "ar";
        document.documentElement.dir = window.lang === "ar" ? "rtl" : "ltr";
        document.documentElement.lang = window.lang;
        createRoot(document.getElementById("root")).render(
          <div style={{ background: "#f7efe9", padding: "1rem", minHeight: "100vh" }}>
            <div style={{ maxWidth: "62rem", margin: "0 auto" }}>
              <EventRequestCard />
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
      "process.env.NODE_ENV": '"development"',
      "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE": '""',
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

const tokens = `
:root{--wesal-maroon:#8b4a52;--wesal-maroon-dark:#5a372d;--wesal-pink:#f3e4e1;--wesal-pink-soft:#f7ebe7;--wesal-cream:#faf7f5;--wesal-white:#fff;--wesal-border:#e8ddd6;--wesal-text:#3b2a24;--wesal-muted:#8a6a5d;}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:var(--wesal-text)}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
${eventRequestCss}
`;

const browser = await chromium.launch({ channel: "chrome" });

async function open(page, lang, state) {
  await page.addInitScript(
    ({ lang, state }) => {
      window.seedLang = lang;
      window.seedConfigState = state;
    },
    { lang, state },
  );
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
  await page.addScriptTag({ content: formBundle });
}

const shots = [
  { file: "config-ready-1280-ar.png", width: 1280, lang: "ar", state: "ready", wait: "event-request-type-grid" },
  { file: "config-ready-390-ar.png", width: 390, lang: "ar", state: "ready", wait: "event-request-type-grid" },
  { file: "config-ready-1280-en.png", width: 1280, lang: "en", state: "ready", wait: "event-request-type-grid" },
  { file: "config-loading-768-ar.png", width: 768, lang: "ar", state: "loading", wait: "event-request-config-loading" },
  { file: "config-empty-768-ar.png", width: 768, lang: "ar", state: "empty", wait: "event-request-config-empty" },
  { file: "config-error-768-ar.png", width: 768, lang: "ar", state: "error", wait: "event-request-config-error" },
  { file: "config-malformed-768-en.png", width: 768, lang: "en", state: "malformed", wait: "event-request-config-error" },
];

for (const shot of shots) {
  const page = await browser.newPage({ viewport: { width: shot.width, height: 1100 } });
  await open(page, shot.lang, shot.state);
  await page.waitForSelector(`[data-testid="${shot.wait}"]`);
  if (shot.state === "ready") {
    const url = await page.evaluate(() => window.__lastConfigUrl);
    if (url !== "/event-requests/configuration") {
      throw new Error(`Expected GET /event-requests/configuration, got ${url}`);
    }
  }
  await page.screenshot({ path: path.join(outDir, shot.file), fullPage: true });
  await page.close();
}

await browser.close();
console.log("screenshot-event-request-int01: ok", outDir);
