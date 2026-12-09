import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";

let bundle = "";

test.beforeAll(async () => {
  bundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React from "react";
import { createRoot } from "react-dom/client";
import HallGallery from "./src/components/halls/HallGallery";
createRoot(document.getElementById("root")).render(
  <HallGallery
    hallName="Wesal Hall"
    images={[
      "https://example.com/hall-a.jpg",
      "https://example.com/hall-b.jpg",
    ]}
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
          name: "stubs",
          setup(b) {
            b.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: "i18n-stub", namespace: "stub" }));
            b.onResolve({ filter: /^next\/image$/ }, () => ({ path: "next-image-stub", namespace: "stub" }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: id }) => {
              if (id === "i18n-stub") {
                return {
                  contents: `export const useT = () => (key, params) =>
  params && params.name ? key + ":" + params.name : key;`,
                  loader: "ts",
                };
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
        "@/lib/body-scroll-lock": path.resolve("src/lib/body-scroll-lock.ts"),
        "@/lib/dialog-focus": path.resolve("src/lib/dialog-focus.ts"),
        "@/components/halls/HallImage": path.resolve("src/components/halls/HallImage.tsx"),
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
  await expect(page.getByTestId("hall-gallery")).toBeVisible();
}

async function focusInsideDialog(page: Page) {
  return page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return Boolean(dialog && dialog.contains(document.activeElement));
  });
}

test("hall gallery lightbox focuses close, traps Tab/Shift+Tab, and restores opener on Escape", async ({
  page,
}) => {
  await mount(page);
  const opener = page.getByTestId("hall-gallery").locator("button").first();
  await opener.focus();
  await opener.click();
  const lightbox = page.getByTestId("hall-gallery-lightbox");
  await expect(lightbox).toBeVisible();
  await expect(page.getByTestId("hall-gallery-lightbox-close")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await focusInsideDialog(page)).toBe(true);
  await page.keyboard.press("Shift+Tab");
  expect(await focusInsideDialog(page)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(lightbox).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("hall gallery close button and backdrop restore focus; repeated open/close stays stable", async ({
  page,
}) => {
  await mount(page);
  const opener = page.getByTestId("hall-gallery").locator("button").first();

  for (let round = 0; round < 2; round += 1) {
    await opener.focus();
    await opener.click();
    const lightbox = page.getByTestId("hall-gallery-lightbox");
    await expect(lightbox).toBeVisible();
    await expect(page.getByTestId("hall-gallery-lightbox-close")).toBeFocused();
    await page.getByTestId("hall-gallery-lightbox-close").click();
    await expect(lightbox).toHaveCount(0);
    await expect(opener).toBeFocused();
  }

  await opener.click();
  await expect(page.getByTestId("hall-gallery-lightbox")).toBeVisible();
  await page.getByTestId("hall-gallery-lightbox").locator('button[aria-label="common.close"]').first().click();
  await expect(page.getByTestId("hall-gallery-lightbox")).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("hall gallery Escape is safe when the opener is removed while open", async ({ page }) => {
  await mount(page);
  const opener = page.getByTestId("hall-gallery").locator("button").first();
  await opener.focus();
  await opener.click();
  await expect(page.getByTestId("hall-gallery-lightbox")).toBeVisible();
  await page.evaluate(() => {
    document.querySelector('[data-testid="hall-gallery"]')?.remove();
  });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("hall-gallery-lightbox")).toHaveCount(0);
});
