import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";

let bundle: string, styles = "";
test.beforeAll(async () => {
  const chunks = path.resolve(".next/static/chunks");
  styles = fs.readdirSync(chunks).filter(file => file.endsWith(".css"))
    .map(file => fs.readFileSync(path.join(chunks, file), "utf8")).filter(css => css.includes(".container-wesal")).join("\n");
  const mocks: Record<string, string> = {
    "next/link": "export default function Link({children,prefetch,...props}){return <a {...props}>{children}</a>}",
    "next/navigation": "export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({push(){}});export const usePathname=()=>new URLSearchParams(location.search).get('role')==='HallOwner'?'/owner/messages':'/profile/messages';",
    "@/components/layout/LanguageProvider": "export const useUiLang=()=>window.lang;",
    "@/components/brand/MabroukFigure": "export default()=>null;",
    "@/hooks/useAccountAccess": `import{useSyncExternalStore}from'react';import{readAuthenticatedAccount,subscribeAuthenticatedAccount}from'@/lib/authenticated-account';import{getStoredAuth}from'@/lib/auth-storage';
      export function useAccountAccess(){const account=useSyncExternalStore(subscribeAuthenticatedAccount,readAuthenticatedAccount);const role=getStoredAuth()?.user?.role;
        return{ready:true,authenticated:!!account,isHallOwner:role==='HallOwner',isAdmin:role==='Admin',isProfessional:['Photographer','EventCoordinator'].includes(role)}}`,
    "@/hooks/useUnreadCount": "export const useUnreadCount=()=>({count:0,ready:true});export const refreshUnreadCount=async()=>{};",
    "@/services/conversation-realtime": "export const markConversationReadOnHub=()=>{};",
    "@/hooks/useAdminChat": "export const useAdminChat=()=>({sendWithAttachment:text=>window.sent.push(text)});",
    "@/hooks/useContactAdmin": "export const useContactAdmin=()=>({preferredHallId:null});",
    "@/components/messages/OwnerConfirmPaymentBar": "export default()=>null;",
    "@/components/messages/ProtectedHallMessageThread": "export default({children})=>children;",
    "@/components/messages/MessagesInboxProvider": `import{useSyncExternalStore}from'react';export function useMessagesInbox(){return useSyncExternalStore(f=>{window.addEventListener('inbox',f);return()=>window.removeEventListener('inbox',f)},()=>window.model)};export const useOptionalMessagesInbox=useMessagesInbox;`,
    "@/i18n": `const catalogs=${JSON.stringify({ ar, en })};export const t=(key,vars={})=>Object.entries(vars).reduce((s,[k,v])=>s.replaceAll('{'+k+'}',String(v)),catalogs[window.lang][key]??key);export const useT=()=>t;export const useTranslateLang=()=>window.lang;`,
    "@/lib/api": `import{ApiError}from'@/lib/api-error';import{getAccessToken}from'@/lib/auth-token';export const apiOrigin=()=>location.origin;export default{async post(p){if(!p.endsWith('/read'))throw Error('Unexpected POST '+p);return{data:undefined}},async get(p){const response=await fetch('/api/v1'+p,{headers:{Authorization:'Bearer '+getAccessToken()}});if(!response.ok)throw new ApiError('errors.request',response.status);return{data:await response.json()}}};`,
  };
  const result = await build({
    stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import React from'react';import{createRoot}from'react-dom/client';
      import Panel from'./src/components/messages/MessagesInboxPanel';import Inbox from'./src/components/messages/MessagesInbox';
      import Dashboard from'./src/components/seeker-dashboard/SeekerMessagesPage';
      import{setStoredAuth,clearAuthSession}from'./src/lib/auth-storage';import{setAccessToken}from'./src/lib/auth-token';
      const params=new URLSearchParams(location.search);window.lang=params.get('lang')||'ar';window.sent=[];document.documentElement.dir=lang==='ar'?'rtl':'ltr';
      sessionStorage.setItem('wesal_messages_inbox_size',JSON.stringify({width:720,height:640}));
      const row=(id,kind='CustomerProvider')=>({conversationId:id,kind,hallId:kind==='HallBooking'?'hall-1':'',hallName:kind==='HallBooking'?'Real Hall':'',otherParticipantId:id,otherParticipantName:'Karim '+id,lastMessagePreview:'Hello',lastMessageAt:'2026-11-27T10:00:00Z',createdAt:'2026-11-27T10:00:00Z',messageCount:1,unreadMessageCount:0,isUnread:false});
      const thread=(id,kind)=>({conversationId:id,hallId:kind==='HallBooking'?'hall-1':'',hallName:kind==='HallBooking'?'Real Hall':'',messages:[{id:'message-1',senderUserId:'viewer',senderName:'Viewer',content:'Hello',sentAt:'2026-11-27T10:00:00Z',delivery:'sent',contextPostId:'post-1',contextTitle:'Post',contextText:'A long post about event arrangements '.repeat(30),contextImageUrl:'/image.png',contextOwnerUserId:id,contextItemAvailable:!params.has('unavailable')}]});
      const emit=()=>window.dispatchEvent(new Event('inbox'));window.actions={
        login(id='viewer',role=params.get('role')||'RegisteredUser'){const token=id+'-token';setAccessToken(token);setStoredAuth({token,user:{id,role}})},
        select(id,kind='CustomerProvider'){window.model={...model,selectedId:id,conversations:[row(id,kind)],thread:thread(id,kind)};emit()},
        logout(){clearAuthSession();window.model={...model,canUseMessaging:false,currentUserId:null,selectedId:null,conversations:[],thread:null,threadStatus:'idle'};emit()}};
      actions.login();window.model={isOpen:true,canUseMessaging:true,currentUserId:'viewer',inboxStatus:'ready',inboxError:null,threadStatus:'ready',threadError:null,draft:'',
        retryInbox(){},retryThread(){},retrySend(){},sendMessage(){},sendAttachment(){},closeInbox(){},selectConversation(){},
        setDraft(value){window.model={...model,draft:value};emit()}};
      actions.select('coordinator');createRoot(document.getElementById('root')).render(params.has('widget')?<Panel/>:<div style={{height:700,display:'flex'}}>{params.has('dashboard')?<Dashboard/>:<Inbox/>}</div>);` },
    bundle: true, write: false, platform: "browser", jsx: "automatic", loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "inquiry-fixtures", setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path: name }) => name in mocks ? { path: name, namespace: "stub" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: name }) => ({ contents: mocks[name], loader: "tsx", resolveDir: process.cwd() }));
    } }],
  });
  bundle = result.outputFiles[0].text;
});

async function mount(page: Page, query = "", options: { hold?: boolean; fail?: boolean } = {}) {
  const calls: Array<{ id: string; owner: string }> = [];
  const pending: Array<() => Promise<void>> = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/inquiry-test") return route.fulfill({ contentType: "text/html", body: '<html><body><div id="root"></div></body></html>' });
    if (url.pathname === "/image.png") return route.fulfill({ contentType: "image/webp", body: fs.readFileSync(path.resolve("public/halls/featured-02.webp")) });
    if (url.pathname.startsWith("/api/v1/profile/")) {
      const id = url.pathname.split("/").pop()!;
      calls.push({ id, owner: route.request().headers().authorization });
      const reply = () => route.fulfill({ status: options.fail ? 500 : 200, contentType: "application/json", body: JSON.stringify({ userId: id,
        role: id === "photographer" ? "Photographer" : "EventCoordinator", displayName: `Karim ${id}`, approvalStatus: "Approved", isPubliclyAvailable: true, posts: [], offers: [] }) }).catch(() => undefined);
      if (options.hold && id === "coordinator") { pending.push(reply); return; }
      return reply();
    }
    return route.abort();
  });
  await page.goto(`http://localhost:3000/inquiry-test?${query}`);
  await page.addScriptTag({ content: bundle });
  expect(styles).toContain("container-wesal"); await page.addStyleTag({ content: styles });
  await expect(page.getByTestId("message-thread")).toBeVisible();
  return { calls, release: () => Promise.all(pending.splice(0).map(reply => reply())) };
}

for (const lang of ["ar", "en"] as const) for (const role of ["RegisteredUser", "HallOwner"]) {
  test(`${lang}: ${role} sees the actual provider role without a phantom hall label`, async ({ page }) => {
    const api = await mount(page, `lang=${lang}&role=${role}`), catalog = lang === "ar" ? ar : en;
    const header = page.getByTestId("message-thread").locator("header");
    await expect(header).toContainText(catalog["posts.role.coordinator"]);
    await expect(page.getByTestId("inbox-conversation")).toContainText(catalog["posts.role.coordinator"]);
    await expect(header).not.toContainText(catalog["common.hall"]);
    await expect(page.getByTestId("inbox-conversation")).not.toContainText(catalog["common.hall"]);
    expect(api.calls).toHaveLength(1);
    await page.evaluate("actions.select('photographer')");
    await expect(header).toContainText(catalog["posts.role.photographer"]);
    expect(api.calls.map(call => call.id)).toEqual(["coordinator", "photographer"]);
  });
}

for (const width of [390, 768, 1366]) {
  test(`compact widget at ${width}px keeps room for messages and sending`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); await mount(page, "widget");
    const card = page.getByTestId("product-inquiry-card"), body = page.getByTestId("message-thread-body");
    await expect(card).toBeVisible();
    expect((await card.boundingBox())!.height).toBeLessThan(80);
    expect((await body.boundingBox())!.height).toBeGreaterThan(180);
    await expect(page.getByRole("link", { name: ar["messages.linkedPost.view"], exact: true })).toHaveAttribute("href", "/posts/post-1");
    await page.locator("textarea").fill("About this post"); await page.getByRole("button", { name: ar["messages.send"], exact: true }).click();
    expect(await page.evaluate("sent")).toEqual(["About this post"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 1366) await page.screenshot({ path: ".next/compact-inquiry-desktop.png" });
  });
}

test("failed profile loading stays generic without assigning a hall-owner role", async ({ page }) => {
  await mount(page, "", { fail: true });
  await expect(page.getByTestId("message-thread").locator("header")).toContainText(ar["messages.role.provider"]);
  await expect(page.getByTestId("message-thread").locator("header")).not.toContainText(ar["messages.role.owner"]);
});

for (const role of ["RegisteredUser", "HallOwner"]) {
  test(`${role}: embedded dashboard uses the same compact context and provider identity`, async ({ page }) => {
    const api = await mount(page, `dashboard&role=${role}`);
    await expect(page.getByTestId("message-thread").locator("header")).toContainText(ar["posts.role.coordinator"]);
    await expect(page.getByTestId("message-thread").locator("header")).not.toContainText(ar["common.hall"]);
    expect((await page.getByTestId("product-inquiry-card").boundingBox())!.height).toBeLessThan(80);
    await expect(page.getByRole("link", { name: ar["messages.linkedPost.view"], exact: true })).toHaveAttribute("href", "/posts/post-1");
    expect(api.calls).toHaveLength(1);
  });
}

test("late provider results cannot overwrite another conversation or login", async ({ page }) => {
  const api = await mount(page, "", { hold: true });
  await expect.poll(() => api.calls.length).toBe(1);
  await page.evaluate("actions.login('other', 'HallOwner');actions.select('photographer')");
  const header = page.getByTestId("message-thread").locator("header");
  await expect(header).toContainText(ar["posts.role.photographer"]);
  await api.release(); await expect(header).toContainText(ar["posts.role.photographer"]);
  await expect(header).not.toContainText(ar["posts.role.coordinator"]);
  expect(api.calls[1].owner).toBe("Bearer other-token");
  await page.evaluate("actions.logout()"); await expect(page.getByTestId("messages-inbox-unauthorized")).toBeVisible();
});

test("real hall conversations keep their hall name and do not request a professional profile", async ({ page }) => {
  const api = await mount(page); await expect.poll(() => api.calls.length).toBe(1);
  await page.evaluate("actions.select('hall-owner', 'HallBooking')");
  await expect(page.getByTestId("message-thread").locator("header")).toContainText("Real Hall");
  await expect(page.getByTestId("message-thread").locator("header")).toContainText(ar["messages.role.owner"]);
  expect(api.calls).toHaveLength(1);
});

test("unavailable linked posts remain compact without a navigation link", async ({ page }) => {
  await mount(page, "unavailable");
  const card = page.getByTestId("product-inquiry-card");
  await expect(card).toContainText(ar["messages.inquiry.unavailable"]);
  await expect(page.getByRole("link", { name: ar["messages.linkedPost.view"], exact: true })).toHaveCount(0);
});
