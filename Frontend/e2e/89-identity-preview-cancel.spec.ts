import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";

/**
 * ISS-CC-001: identity preview fetch must revoke blob URLs when viewing is cancelled.
 */
let bundle = "";

test.beforeAll(async () => {
  bundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React from "react";
import { createRoot } from "react-dom/client";
import HallIdentityDocumentSection from "./src/components/owner-management/HallIdentityDocumentSection";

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

const profile = {
  id: "u1",
  fullName: "Owner",
  email: "o@wesal.test",
  role: "HallOwner",
  isIdentityDocumentUploaded: true,
};

createRoot(document.getElementById("root")).render(
  <HallIdentityDocumentSection profile={profile} reload={() => {}} />
);
window.__urlAudit = { created, revoked };`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "stubs",
          setup(b) {
            b.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: "i18n-stub", namespace: "stub" }));
            b.onResolve({ filter: /^@\/services\/owner-identity-document$/ }, () => ({
              path: "identity-stub",
              namespace: "stub",
            }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: id }) => {
              if (id === "i18n-stub") {
                return { contents: `export const useT = () => (key) => key;`, loader: "ts" };
              }
              return {
                contents: `export async function uploadIdentityDocument() {
  return { hasDocument: true };
}
export async function fetchIdentityDocumentUrl() {
  await new Promise((r) => setTimeout(r, 120));
  return URL.createObjectURL(new Blob([new Uint8Array([9,9,9])], { type: "application/pdf" }));
}`,
                loader: "ts",
                resolveDir: process.cwd(),
              };
            });
          },
        },
      ],
      alias: {
        "@/components/owner-management/HallIdentityDocumentSection": path.resolve(
          "src/components/owner-management/HallIdentityDocumentSection.tsx",
        ),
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
  await expect(page.getByTestId("owner-settings-identity")).toBeVisible();
}

test("hiding identity preview while loading revokes the in-flight blob URL", async ({ page }) => {
  await mount(page);
  await page.getByTestId("owner-identity-view").click();
  // Cancel before slow fetch completes.
  await page.waitForTimeout(30);
  await page.getByTestId("owner-identity-view").click();
  await page.waitForTimeout(200);
  const audit = await page.evaluate(
    () => (window as unknown as { __urlAudit: { created: string[]; revoked: string[] } }).__urlAudit,
  );
  expect(audit.created.length).toBeGreaterThan(0);
  const leaked = audit.created.filter((url) => !audit.revoked.includes(url));
  expect(leaked).toEqual([]);
  await expect(page.getByTestId("owner-identity-preview")).toHaveCount(0);
});

test("completed identity preview is revoked when hidden", async ({ page }) => {
  await mount(page);
  await page.getByTestId("owner-identity-view").click();
  await expect(page.getByTestId("owner-identity-preview")).toBeVisible({ timeout: 5000 });
  await page.getByTestId("owner-identity-view").click();
  await expect(page.getByTestId("owner-identity-preview")).toHaveCount(0);
  const audit = await page.evaluate(
    () => (window as unknown as { __urlAudit: { created: string[]; revoked: string[] } }).__urlAudit,
  );
  const leaked = audit.created.filter((url) => !audit.revoked.includes(url));
  expect(leaked).toEqual([]);
});
