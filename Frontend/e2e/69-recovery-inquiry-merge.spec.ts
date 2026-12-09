import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let script: string;
test.beforeAll(async () => {
  const result = await build({
    stdin: {
      contents: "import{startConversationFromPost,startConversationFromOffer}from'./src/services/conversations';window.services={post:startConversationFromPost,offer:startConversationFromOffer};",
      resolveDir: process.cwd(),
    },
    bundle: true, write: false, platform: "browser", format: "iife",
    plugins: [{ name: "isolated-api", setup(b) {
      const mocks: Record<string, string> = {
        "@/lib/api": `window.calls=[];export const apiOrigin=()=>location.origin;export default{post(path,body,config){return new Promise((resolve,reject)=>window.calls.push({path,body,config,resolve:payload=>resolve({data:payload}),reject}))}};`,
        "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
        "@/i18n": "export const t=key=>key;",
      };
      b.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "mock" } : undefined);
      b.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path], loader: "js" }));
    } }],
  });
  script = result.outputFiles[0].text;
});

for (const kind of ["post", "offer"] as const) {
  test(`${kind}: existing direct inquiry keeps endpoint, ID and AbortSignal`, async ({ page }) => {
    await page.route("**/__recovery-merge", r => r.fulfill({ contentType: "text/html", body: "<html></html>" }));
    await page.goto("/__recovery-merge"); await page.addScriptTag({ content: script });
    await page.evaluate(`window.controller=new AbortController();window.result=null;void services.${kind}('content/one',controller.signal).then(r=>window.result=r)`);
    expect(await page.evaluate("calls.map(x=>({path:x.path,sameSignal:x.config.signal===controller.signal}))"))
      .toEqual([{ path: `/${kind}s/content%2Fone/conversation`, sameSignal: true }]);
    await page.evaluate("calls[0].resolve({data:{conversationId:'exact-conversation'}})");
    await expect.poll(() => page.evaluate("result?.conversationId")).toBe("exact-conversation");
  });

  test(`${kind}: GitHub provider-first behavior coexists with cancellation and explicit content`, async ({ page }) => {
    await page.route("**/__recovery-merge", r => r.fulfill({ contentType: "text/html", body: "<html></html>" }));
    await page.goto("/__recovery-merge"); await page.addScriptTag({ content: script });
    await page.evaluate(`window.controller=new AbortController();window.result=null;void services.${kind}('content-one',controller.signal,{providerUserId:'provider-one'}).then(r=>window.result=r)`);
    expect(await page.evaluate("calls[0].path")).toBe("/professionals/provider-one/conversations");
    await page.evaluate("calls[0].resolve({data:{conversationId:'provider-thread'}})");
    await expect.poll(() => page.evaluate("result?.conversationId")).toBe("provider-thread");
    expect(await page.evaluate("calls.map(x=>({path:x.path,sameSignal:x.config.signal===controller.signal}))"))
      .toEqual([
        { path: "/professionals/provider-one/conversations", sameSignal: true },
        { path: `/${kind}s/content-one/conversation`, sameSignal: true },
      ]);
    expect(await page.evaluate(`result.${kind === "post" ? "contextPostId" : "contextOfferId"}`)).toBe("content-one");
    await page.evaluate("calls[1].resolve({conversationId:'provider-thread'})");
  });

  test(`${kind}: cancelled provider request cannot start a later content request`, async ({ page }) => {
    await page.route("**/__recovery-merge", r => r.fulfill({ contentType: "text/html", body: "<html></html>" }));
    await page.goto("/__recovery-merge"); await page.addScriptTag({ content: script });
    await page.evaluate(`window.controller=new AbortController();window.failure=null;void services.${kind}('content-one',controller.signal,{providerUserId:'provider-one'}).catch(e=>window.failure=e.name)`);
    await page.evaluate("controller.abort();calls[0].resolve({conversationId:'obsolete-thread'})");
    await expect.poll(() => page.evaluate("failure")).toBe("AbortError");
    expect(await page.evaluate("calls.length")).toBe(1);
  });

  test(`${kind}: already aborted inquiry sends no requests`, async ({ page }) => {
    await page.route("**/__recovery-merge", r => r.fulfill({ contentType: "text/html", body: "<html></html>" }));
    await page.goto("/__recovery-merge"); await page.addScriptTag({ content: script });
    await page.evaluate(`window.controller=new AbortController();controller.abort();window.failure=null;void services.${kind}('content-one',controller.signal,{providerUserId:'provider-one'}).catch(e=>window.failure=e.name)`);
    await expect.poll(() => page.evaluate("failure")).toBe("AbortError");
    expect(await page.evaluate("calls.length")).toBe(0);
  });
}
