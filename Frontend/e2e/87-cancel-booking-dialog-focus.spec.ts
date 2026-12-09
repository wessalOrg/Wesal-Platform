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
        contents: `import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import CancelBookingDialog from "./src/components/bookings/CancelBookingDialog";

const booking = {
  bookingId: "b1",
  hallId: "h1",
  hallName: "Hall",
  date: "2026-12-05",
  status: "Confirmed",
};

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" data-testid="open-cancel" onClick={() => setOpen(true)}>
        Open cancel
      </button>
      <CancelBookingDialog
        booking={open ? booking : null}
        busy={false}
        onClose={() => setOpen(false)}
        onConfirm={() => setOpen(false)}
      />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<Harness />);`,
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
            b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
              contents: `export const useT = () => (key) => key;`,
              loader: "ts",
            }));
          },
        },
      ],
      alias: {
        "@/lib/body-scroll-lock": path.resolve("src/lib/body-scroll-lock.ts"),
        "@/lib/dialog-focus": path.resolve("src/lib/dialog-focus.ts"),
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
  await expect(page.getByTestId("open-cancel")).toBeVisible();
}

test("cancel booking dialog focuses confirm, traps Tab, and restores opener on Escape", async ({
  page,
}) => {
  await mount(page);
  const opener = page.getByTestId("open-cancel");
  await opener.focus();
  await opener.click();
  await expect(page.getByTestId("booking-cancel-dialog")).toBeVisible();
  await expect(page.getByTestId("booking-cancel-confirm")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    }),
  ).toBe(true);
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && dialog.contains(document.activeElement));
    }),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("booking-cancel-dialog")).toHaveCount(0);
  await expect(opener).toBeFocused();
});
