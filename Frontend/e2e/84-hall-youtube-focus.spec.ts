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
import HallYouTubeEmbed from "./src/components/halls/HallYouTubeEmbed";
createRoot(document.getElementById("root")).render(
  <HallYouTubeEmbed url="https://www.youtube.com/watch?v=dQw4w9WgXcQ" variant="poster" />
);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "i18n-stub",
          setup(b) {
            b.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: "i18n-stub", namespace: "stub" }));
            b.onResolve({ filter: /^@\/hooks\/useHydrated$/ }, () => ({ path: "hydrated-stub", namespace: "stub" }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path: id }) => {
              if (id === "i18n-stub") {
                return {
                  contents: `export const useT = () => (key) => key;
export const useTranslateLang = () => ({ lang: "en", t: (key) => key });`,
                  loader: "ts",
                };
              }
              return {
                contents: `export const useHydrated = () => true;`,
                loader: "ts",
              };
            });
          },
        },
      ],
      alias: {
        "@/lib/body-scroll-lock": path.resolve("src/lib/body-scroll-lock.ts"),
        "@/lib/dialog-focus": path.resolve("src/lib/dialog-focus.ts"),
        "@/lib/youtube-embed": path.resolve("src/lib/youtube-embed.ts"),
      },
    })
  ).outputFiles[0].text;
});

async function mount(page: Page) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({ contentType: "text/html", body: '<html><body><div id="root"></div></body></html>' })
      : route.abort(),
  );
  await page.goto("http://127.0.0.1:3078/halls");
  await page.addScriptTag({ content: bundle });
  await expect(page.getByTestId("hall-youtube-open")).toBeVisible();
}

test("hall YouTube modal focuses close, traps Tab, and restores the opener on Escape", async ({ page }) => {
  await mount(page);
  const opener = page.getByTestId("hall-youtube-open");
  await opener.focus();
  await opener.click();
  const modal = page.getByTestId("hall-youtube-modal");
  await expect(modal).toBeVisible();
  await expect(page.getByTestId("hall-youtube-close")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return Boolean(dialog && dialog.contains(document.activeElement));
  })).toBe(true);
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await expect(opener).toBeFocused();
});
