import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";

let authBundle = "";
let photosBundle = "";

const LOGICAL_CSS = `
html, body { margin: 0; }
[data-testid="auth-minimal-header"] { position: relative; height: 56px; width: 100%; }
[data-testid="auth-minimal-header"] > div { position: relative; height: 56px; width: 100%; }
.absolute { position: absolute; }
.start-4 { inset-inline-start: 1rem; }
.sm\\:start-6 { inset-inline-start: 1.5rem; }
.lg\\:start-6 { inset-inline-start: 1.5rem; }
.xl\\:start-10 { inset-inline-start: 2.5rem; }
.end-4 { inset-inline-end: 1rem; }
.sm\\:end-6 { inset-inline-end: 1.5rem; }
.lg\\:end-6 { inset-inline-end: 1.5rem; }
.xl\\:end-10 { inset-inline-end: 2.5rem; }
.rtl\\:rotate-180 { transform: rotate(0deg); }
[dir="rtl"] .rtl\\:rotate-180 { transform: rotate(180deg); }
`;

test.beforeAll(async () => {
  authBundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React from "react";
import { createRoot } from "react-dom/client";
import AuthMinimalHeader from "./src/components/auth/AuthMinimalHeader";
document.documentElement.setAttribute("dir", "rtl");
createRoot(document.getElementById("root")).render(<AuthMinimalHeader />);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "auth-stubs",
          setup(b) {
            b.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: "i18n-stub", namespace: "stub" }));
            b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "next-link-stub", namespace: "stub" }));
            b.onResolve({ filter: /^@\/components\/brand\/WesalBrandLockup$/ }, () => ({
              path: "brand-stub",
              namespace: "stub",
            }));
            b.onResolve({ filter: /^@\/components\/layout\/LanguageSwitcher$/ }, () => ({
              path: "lang-stub",
              namespace: "stub",
            }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: id }) => {
              if (id === "i18n-stub") {
                return { contents: `export const useT = () => (key) => key;`, loader: "ts" };
              }
              if (id === "next-link-stub") {
                return {
                  contents: `import React from "react";
export default function Link(props) {
  const rest = Object.assign({}, props);
  const href = rest.href; const children = rest.children;
  delete rest.href; delete rest.children;
  return React.createElement("a", Object.assign({ href }, rest), children);
}`,
                  loader: "ts",
                  resolveDir: process.cwd(),
                };
              }
              if (id === "brand-stub") {
                return {
                  contents: `import React from "react";
export default function WesalBrandLockup() {
  return React.createElement("span", { "data-testid": "brand-lockup" }, "Wesal");
}`,
                  loader: "ts",
                  resolveDir: process.cwd(),
                };
              }
              return {
                contents: `import React from "react";
export default function LanguageSwitcher() {
  return React.createElement("button", { type: "button", "data-testid": "language-switcher" }, "AR");
}`,
                loader: "ts",
                resolveDir: process.cwd(),
              };
            });
          },
        },
      ],
    })
  ).outputFiles[0].text;

  photosBundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React from "react";
import { createRoot } from "react-dom/client";
import HallManagementPhotosSection from "./src/components/owner-management/halls/HallManagementPhotosSection";
createRoot(document.getElementById("root")).render(
  <HallManagementPhotosSection
    existingPhotos={[]}
    newPhotos={[]}
    coverPhotoUrl={null}
    fieldErrors={{}}
    disabled={false}
    onRemoveExisting={() => {}}
    onSetCover={() => {}}
    onAddNew={() => {}}
    onRemoveNew={() => {}}
    resolveError={(value) => value}
  />
);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "photos-stubs",
          setup(b) {
            b.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: "i18n-stub", namespace: "stub" }));
            b.onResolve({ filter: /^next\/image$/ }, () => ({ path: "next-image-stub", namespace: "stub" }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: id }) => {
              if (id === "i18n-stub") {
                return { contents: `export const useT = () => (key) => key;`, loader: "ts" };
              }
              return {
                contents: `import React from "react";
export default function Image(props) {
  const rest = Object.assign({}, props);
  delete rest.fill; delete rest.priority;
  return React.createElement("img", rest);
}`,
                loader: "ts",
                resolveDir: process.cwd(),
              };
            });
          },
        },
      ],
      alias: {
        "@/lib/hall-image-validation": path.resolve("src/lib/hall-image-validation.ts"),
        "@/hooks/useHallImagePreviews": path.resolve("src/hooks/useHallImagePreviews.ts"),
        "@/components/owner-management/add-hall/HallFormField": path.resolve(
          "src/components/owner-management/add-hall/HallFormField.tsx",
        ),
        "@/components/owner-management/add-hall/HallFormSection": path.resolve(
          "src/components/owner-management/add-hall/HallFormSection.tsx",
        ),
        "@/components/halls/HallImage": path.resolve("src/components/halls/HallImage.tsx"),
      },
    })
  ).outputFiles[0].text;
});

async function mountHtml(page: Page, script: string, dir = "rtl") {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: `<html dir="${dir}"><head></head><body><div id="root"></div></body></html>`,
        })
      : route.abort(),
  );
  await page.goto("http://127.0.0.1:3078/halls");
  await page.addStyleTag({ content: LOGICAL_CSS });
  await page.addScriptTag({ content: script });
}

test("auth minimal header computes RTL start/end positions with a right-facing back arrow", async ({
  page,
}) => {
  await mountHtml(page, authBundle, "rtl");
  const header = page.getByTestId("auth-minimal-header");
  await expect(header).toBeVisible();

  const metrics = await page.evaluate(() => {
    const brand = document.querySelector('[data-testid="auth-minimal-header"] > div > div');
    const back = document.querySelector('[data-testid="auth-back-home"]');
    const arrow = back?.querySelector("svg");
    if (!(brand instanceof HTMLElement) || !(back instanceof HTMLElement) || !(arrow instanceof SVGElement)) {
      return null;
    }
    const brandBox = brand.getBoundingClientRect();
    const backBox = back.getBoundingClientRect();
    const transform = getComputedStyle(arrow).transform;
    return {
      brandClass: brand.className,
      backClass: back.className,
      arrowClass: arrow.getAttribute("class") || "",
      brandLeft: brandBox.left,
      backLeft: backBox.left,
      transform,
    };
  });

  expect(metrics).not.toBeNull();
  expect(metrics!.brandClass).toContain("end-4");
  expect(metrics!.brandClass).not.toContain("right-4");
  expect(metrics!.backClass).toContain("start-4");
  expect(metrics!.backClass).not.toContain("left-4");
  expect(metrics!.arrowClass).not.toContain("rtl:rotate-180");
  // In RTL, inline-start (back home) is on the right; inline-end (brand) on the left.
  expect(metrics!.backLeft).toBeGreaterThan(metrics!.brandLeft);
  // Keep the chevron pointing right in RTL (no mirroring).
  expect(metrics!.transform === "none" || metrics!.transform === "matrix(1, 0, 0, 1, 0, 0)").toBe(true);
});

test("hall edit photos label names the file input and keeps unique ids", async ({ page }) => {
  await mountHtml(page, photosBundle, "ltr");
  await expect(page.locator("input#hall-mgmt-photos")).toHaveCount(1);
  const linked = await page.evaluate(() => {
    const label = document.querySelector('label[for="hall-mgmt-photos"]');
    const input = document.getElementById("hall-mgmt-photos");
    const ids = Array.from(document.querySelectorAll("[id]")).map((el) => el.id);
    const unique = new Set(ids).size === ids.length;
    return {
      linked: Boolean(label && input && input instanceof HTMLInputElement && input.type === "file"),
      unique,
      accessibleName: input instanceof HTMLInputElement ? (label?.textContent || "").trim() : "",
    };
  });
  expect(linked.linked).toBe(true);
  expect(linked.unique).toBe(true);
  expect(linked.accessibleName.length).toBeGreaterThan(0);
  await expect(page.locator("#hall-mgmt-photos-list")).toHaveCount(0);
  await expect(page.locator("#hall-mgmt-photos-empty")).toHaveCount(1);
});
