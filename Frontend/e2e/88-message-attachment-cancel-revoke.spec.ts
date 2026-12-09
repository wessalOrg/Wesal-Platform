import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";

/**
 * ISS-CC-002: cancelled attachment responses must revoke blob URLs created after cancel.
 */
let bundle = "";

test.beforeAll(async () => {
  bundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { useMessageAttachment } from "./src/hooks/useMessageAttachment";

const created = [];
const revoked = [];
const realCreate = URL.createObjectURL.bind(URL);
const realRevoke = URL.revokeObjectURL.bind(URL);
URL.createObjectURL = (blob) => {
  const url = realCreate(blob);
  created.push(url);
  window.__urlAudit = { created: created.slice(), revoked: revoked.slice() };
  return url;
};
URL.revokeObjectURL = (url) => {
  revoked.push(url);
  window.__urlAudit = { created: created.slice(), revoked: revoked.slice() };
  realRevoke(url);
};

function Probe({ messageId, enabled }) {
  const { url, status } = useMessageAttachment("c1", messageId, enabled, null);
  return (
    <div
      data-testid="probe"
      data-status={status}
      data-url={url || ""}
      style={{ minHeight: "24px", padding: "4px" }}
    >
      <span>{status}</span>
      {url ? <img data-testid="thumb" src={url} alt="" width={16} height={16} /> : null}
    </div>
  );
}

function App() {
  const [messageId, setMessageId] = useState("m1");
  const [enabled, setEnabled] = useState(true);
  const [mounted, setMounted] = useState(true);
  return (
    <div>
      <button type="button" data-testid="switch" onClick={() => setMessageId("m2")}>switch</button>
      <button type="button" data-testid="disable" onClick={() => setEnabled(false)}>disable</button>
      <button type="button" data-testid="unmount" onClick={() => setMounted(false)}>unmount</button>
      {mounted ? (
        <Probe messageId={messageId} enabled={enabled} />
      ) : (
        <div data-testid="gone" style={{ minHeight: "24px", padding: "4px" }}>gone</div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
window.__urlAudit = { created, revoked };`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "api-stub",
          setup(b) {
            b.onResolve({ filter: /^@\/lib\/api$/ }, () => ({ path: "api-stub", namespace: "stub" }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
              contents: `let delayMs = 80;
export default {
  async get() {
    await new Promise((r) => setTimeout(r, delayMs));
    return { data: new Blob([new Uint8Array([1,2,3])], { type: "image/png" }) };
  }
};`,
              loader: "ts",
              resolveDir: process.cwd(),
            }));
          },
        },
      ],
      alias: {
        "@/hooks/useMessageAttachment": path.resolve("src/hooks/useMessageAttachment.ts"),
      },
    })
  ).outputFiles[0].text;
});

async function mount(page: Page) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: '<html><body><div id="root"></div></body></html>',
        })
      : route.abort(),
  );
  await page.goto("http://127.0.0.1:3078/halls");
  await page.addScriptTag({ content: bundle });
  await expect(page.getByTestId("probe")).toBeVisible();
}

test("cancelling a pending attachment request revokes any blob created after cancel", async ({
  page,
}) => {
  await mount(page);
  // Switch message before slow response settles → previous effect cleanup cancels.
  await page.getByTestId("switch").click();
  await expect(page.getByTestId("probe")).toHaveAttribute("data-status", /loading|ready|error/);
  await page.waitForTimeout(250);
  const audit = await page.evaluate(() => (window as unknown as { __urlAudit: { created: string[]; revoked: string[] } }).__urlAudit);
  expect(audit.created.length).toBeGreaterThan(0);
  // Every created URL must eventually be revoked or still owned by current ready thumb.
  const status = await page.getByTestId("probe").getAttribute("data-status");
  const currentUrl = await page.getByTestId("probe").getAttribute("data-url");
  const leaked = audit.created.filter(
    (url) => !audit.revoked.includes(url) && url !== currentUrl,
  );
  expect(leaked).toEqual([]);
  if (status === "ready") {
    expect(currentUrl).toBeTruthy();
    expect(audit.created.includes(currentUrl!)).toBe(true);
  }
});

test("unmount before attachment completion does not leave unreclaimed blob URLs", async ({
  page,
}) => {
  await mount(page);
  await page.getByTestId("unmount").click();
  await expect(page.getByTestId("gone")).toBeVisible();
  await page.waitForTimeout(250);
  const audit = await page.evaluate(() => (window as unknown as { __urlAudit: { created: string[]; revoked: string[] } }).__urlAudit);
  const leaked = audit.created.filter((url) => !audit.revoked.includes(url));
  expect(leaked).toEqual([]);
});
