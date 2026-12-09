import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";
import { mountProductionMessaging, productionMessagesTrigger } from "./helpers/messaging-accessibility-production";
import { buildInquiryHarness, mountInquiryHarness } from "./helpers/conversation-inquiry-harness";

test.beforeAll(buildInquiryHarness);
test("MSG15 full page and floating composers have unique IDs", async ({ page }) => {
  await mountInquiryHarness(page, "a11y&lang=en");
  await page.evaluate("updateUi({initiators:false,pageComposer:true});inbox.openInbox('old-thread')");
  await expect(page.locator("textarea")).toHaveCount(2);
  const ids = await page.locator("textarea").evaluateAll(fields => fields.map(field => field.id));
  expect(new Set(ids).size).toBe(2);
});

async function ready(page: Page, lang = "en") {
  await mountInquiryHarness(page, `a11y&lang=${lang}`); await page.evaluate("updateUi({initiators:false})");
}
async function associations(page: Page) {
  const relationships = await page.locator("textarea").evaluateAll(fields => fields.map(field => ({
    id: field.id, labels: field.labels?.length,
    matched: Array.from(field.labels ?? []).every(label => label.htmlFor === field.id && label.control === field),
    descriptions: (field.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).every(id => Boolean(document.getElementById(id))),
  })));
  expect(new Set(relationships.map(item => item.id)).size).toBe(relationships.length);
  for (const item of relationships) { expect(item.id).toBeTruthy(); expect(item.labels).toBe(1); expect(item.matched).toBe(true); expect(item.descriptions).toBe(true); }
  return relationships.map(item => item.id);
}

for (const lang of ["ar", "en"]) for (const width of [390, 768, 1366]) test(`MSG15 ${lang} ${width}px: simultaneous IDs and drafts for different conversations`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await ready(page, lang);
  await page.evaluate("updateUi({pageComposer:true})"); const pageField = page.getByTestId("standalone-page").locator("textarea");
  await pageField.fill("Independent page draft"); const pageId = await pageField.getAttribute("id");
  await page.getByTestId("navbar-messages-trigger").click(); await page.evaluate("inbox.selectConversation('old-thread')");
  const field = page.getByTestId("messages-inbox-overlay").locator("textarea"); await expect(field).toBeEnabled();
  const ids = await associations(page); await field.fill("Floating draft"); await expect(field).toBeFocused();
  await page.evaluate("updateUi({search:'attach=1'})"); await expect(field).toHaveAttribute("aria-describedby", /attachment-hint/); await associations(page);
  expect(await associations(page)).toEqual(ids);
  await page.keyboard.press("Escape"); await expect(pageField).toHaveValue("Independent page draft");
  await pageField.focus(); await page.keyboard.type(" kept"); await expect(pageField).toHaveValue("Independent page draft kept");
  await expect(pageField).toHaveAttribute("id", pageId!);
  await page.getByTestId("navbar-messages-trigger").click(); await expect(field).toHaveValue("Floating draft"); await associations(page);
});

test("MSG15 explicit identical prefixes still produce separate label and description targets", async ({ page }) => {
  await ready(page); await page.evaluate("updateUi({duplicateComposers:true})"); await associations(page);
  const forms = page.getByTestId("duplicate-composers").locator("form");
  for (let i = 0; i < 2; i++) {
    const form = forms.nth(i), field = form.locator("textarea");
    await form.locator("label").evaluate(label => label.click()); await expect(field).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.type(" changed"); await expect(field).toHaveValue(i === 0 ? "First changed" : "Second changed");
    const description = await field.getAttribute("aria-describedby"); expect(description).toBeTruthy();
    expect(await form.locator("[data-testid=message-attach-hint]").getAttribute("id")).toBe(description);
  }
});

test("MSG15 conversation switching retains stable IDs and separate conversation drafts", async ({ page }) => {
  await ready(page); await page.getByTestId("navbar-messages-trigger").click(); await page.evaluate("inbox.selectConversation('old-thread')");
  const field = page.getByTestId("messages-inbox-overlay").locator("textarea"); await expect(field).toBeEnabled(); const id = await field.getAttribute("id");
  await field.fill("Old conversation"); await page.evaluate("inbox.selectConversation('new-thread')"); await expect(field).toBeEnabled(); await field.fill("New conversation");
  await expect(field).toHaveAttribute("id", id!); await page.evaluate("inbox.selectConversation('old-thread')");
  await expect(field).toHaveValue("Old conversation"); await expect(field).toHaveAttribute("id", id!); await associations(page);
});

test("MSG15 account switching remounts clean composers without leaking the previous draft", async ({ page }) => {
  await ready(page); await page.getByTestId("navbar-messages-trigger").click(); await page.evaluate("inbox.selectConversation('old-thread')");
  let field = page.getByTestId("messages-inbox-overlay").locator("textarea"); await expect(field).toBeEnabled(); await field.fill("Private A draft");
  await page.evaluate("login('account-B')"); await expect(page.getByTestId("messages-inbox-overlay")).toHaveCount(0);
  await page.getByTestId("navbar-messages-trigger").click(); await page.evaluate("inbox.selectConversation('old-thread')");
  field = page.getByTestId("messages-inbox-overlay").locator("textarea"); await expect(field).toBeEnabled(); await expect(field).toHaveValue(""); await associations(page);
});

test("MSG15 Enter sends through the existing contract while Shift+Enter retains a newline", async ({ page }) => {
  await ready(page); await page.getByTestId("navbar-messages-trigger").click(); await page.evaluate("inbox.selectConversation('old-thread')");
  const field = page.getByTestId("messages-inbox-overlay").locator("textarea"); await expect(field).toBeEnabled();
  await field.fill("Line one"); await field.press("End"); await field.press("Shift+Enter"); await field.press("L");
  await expect(field).toHaveValue("Line one\nL"); expect(await page.evaluate("sent.length")).toBe(0);
  await field.press("Enter"); await expect.poll(() => page.evaluate("sent.length")).toBe(1);
  expect(await page.evaluate("sent[0].path")).toBe("/conversations/old-thread/messages");
  expect(await page.evaluate("sent[0].body.content")).toBe("Line one\nL"); await expect(field).toHaveValue("");
});

for (const lang of ["ar", "en"] as const) test(`MSG15 ${lang}: production React server markup hydrates with stable label IDs`, async ({ page }) => {
  const errors: string[] = []; page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import React from 'react';import{hydrateRoot}from'react-dom/client';import{renderToString}from'react-dom/server';import Composer from'./src/components/messages/MessageComposer';
    function App(){const[value,setValue]=React.useState('Hydrated');return <><Composer id='same-server-prefix' value={value} onChange={setValue} onSend={()=>{}} disabled={false} promptAttach/><Composer id='same-server-prefix' value='Second' onChange={()=>{}} onSend={()=>{}} disabled={false} promptAttach/><button id='hydration-update' onClick={()=>setValue('Updated')}>Update</button></>}
    const root=document.getElementById('root');root.innerHTML=renderToString(<App/>);window.beforeIds=[...root.querySelectorAll('textarea')].map(x=>x.id);hydrateRoot(root,<App/>);` }, bundle: true, write: false, platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "composer-i18n", setup(builder) {
      builder.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: "i18n", namespace: "translations" }));
      builder.onLoad({ filter: /.*/, namespace: "translations" }, () => ({ contents: `const catalog=${JSON.stringify(lang === "ar" ? ar : en)};export const useT=()=>key=>catalog[key]||key;` }));
    } }],
  });
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: '<html><body><div id="root"></div></body></html>' }));
  await page.goto("http://localhost:3000/composer-hydration"); await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.locator("#hydration-update").click(); await expect(page.locator("textarea").first()).toHaveValue("Updated");
  expect(await associations(page)).toEqual(await page.evaluate("beforeIds")); expect(errors).toEqual([]);
});

test.describe("MSG15 real production rendering", () => {
  test.skip(!process.env.WESAL_ACCESSIBILITY_PRODUCTION, "Requires an isolated frontend production server with mocked APIs.");
  for (const lang of ["ar", "en"]) for (const width of [390, 768, 1366]) test(`${lang} ${width}px: hydrated page and floating composers coexist`, async ({ page }) => {
    const hydrationErrors: string[] = [];
    page.on("console", msg => { if (msg.type() === "error" && /hydrat|Minified React error/i.test(msg.text())) hydrationErrors.push(msg.text()); });
    await page.setViewportSize({ width, height: 900 }); let trigger = await mountProductionMessaging(page, lang);
    const pageId = await page.locator("textarea").first().getAttribute("id"); await associations(page);
    await trigger.click(); const field = page.getByTestId("messages-inbox-overlay").locator("textarea");
    await expect(field).toBeEnabled(); await expect(page.locator("textarea")).toHaveCount(2);
    const ids = await associations(page); await field.fill("Stable production identifiers"); expect(await associations(page)).toEqual(ids);
    await page.keyboard.press("Escape"); await expect(page.locator("textarea").first()).toHaveAttribute("id", pageId!);
    await page.reload(); await expect(page.locator("textarea").first()).toBeEnabled(); trigger = await productionMessagesTrigger(page, lang);
    await trigger.click(); await expect(page.locator("textarea")).toHaveCount(2); await associations(page); expect(hydrationErrors).toEqual([]);
  });
});
