import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";

/**
 * ISS-SEC-STORE-001: help-center tickets must be account-scoped and cleared on logout.
 */
let bundle = "";

test.beforeAll(async () => {
  bundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  clearHelpCenterAccountCache,
  createHelpTicket,
  getHelpTicketsSnapshot,
  listHelpTickets,
  replaceHelpTickets,
  subscribeHelpCenter,
} from "./src/lib/help-center-storage";
import { AUTH_CHANGE_EVENT, clearStoredAuth, setStoredAuth } from "./src/lib/auth-storage";
import { setAccessToken, clearAccessToken } from "./src/lib/auth-token";

function login(userId) {
  setAccessToken("tok-" + userId);
  setStoredAuth({ token: "tok-" + userId, user: { id: userId, name: userId } });
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

function logout() {
  clearAccessToken();
  clearStoredAuth();
  clearHelpCenterAccountCache();
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

function App() {
  const [ticketIds, setTicketIds] = useState([]);
  const [legacyRaw, setLegacyRaw] = useState("");
  const refresh = () => {
    setTicketIds(listHelpTickets().map((t) => t.id));
    setLegacyRaw(window.localStorage.getItem("wesal_help_center_v1") || "");
  };
  useEffect(() => subscribeHelpCenter(refresh), []);
  useEffect(() => { refresh(); }, []);

  return (
    <div>
      <button type="button" data-testid="login-a" onClick={() => { login("user-a"); refresh(); }}>A</button>
      <button type="button" data-testid="login-b" onClick={() => { login("user-b"); refresh(); }}>B</button>
      <button type="button" data-testid="logout" onClick={() => { logout(); refresh(); }}>out</button>
      <button
        type="button"
        data-testid="seed-a"
        onClick={() => {
          createHelpTicket({ userId: "user-a", userName: "A", question: "secret-from-a" });
          refresh();
        }}
      >
        seed
      </button>
      <button
        type="button"
        data-testid="poison-legacy"
        onClick={() => {
          window.localStorage.setItem(
            "wesal_help_center_v1",
            JSON.stringify({
              version: 1,
              tickets: [{
                id: "legacy-leak",
                userId: "user-a",
                userName: "A",
                question: "should-not-leak",
                createdAt: new Date().toISOString(),
                status: "open",
                reply: null,
                repliedAt: null,
                userUnread: false,
                adminUnread: true,
              }],
            }),
          );
          refresh();
        }}
      >
        poison
      </button>
      <pre data-testid="ids" style={{ minHeight: "24px", padding: "4px" }}>{ticketIds.join(",") || "none"}</pre>
      <pre data-testid="legacy" style={{ minHeight: "24px", padding: "4px" }}>{legacyRaw || "none"}</pre>
      <pre data-testid="snapshot" style={{ minHeight: "24px", padding: "4px" }}>{getHelpTicketsSnapshot().map((t) => t.question).join("|") || "none"}</pre>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "help-tickets-stub",
          setup(b) {
            b.onResolve({ filter: /^@\/services\/help-tickets$/ }, () => ({
              path: "help-tickets-stub",
              namespace: "stub",
            }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
              contents: `export function hasHelpTicketsSession() { return false; }
export async function fetchMyHelpTickets() { return []; }
export async function fetchAllHelpTickets() { return []; }`,
              loader: "ts",
              resolveDir: process.cwd(),
            }));
          },
        },
      ],
      alias: {
        "@/lib/help-center-storage": path.resolve("src/lib/help-center-storage.ts"),
        "@/lib/auth-storage": path.resolve("src/lib/auth-storage.ts"),
        "@/lib/auth-token": path.resolve("src/lib/auth-token.ts"),
        "@/lib/authenticated-account": path.resolve("src/lib/authenticated-account.ts"),
        "@/lib/auth-persist": path.resolve("src/lib/auth-persist.ts"),
        "@/types/help-center": path.resolve("src/types/help-center.ts"),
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
  await expect(page.getByTestId("ids")).toBeVisible();
}

test("account B does not see account A help tickets after switch", async ({ page }) => {
  await mount(page);
  await page.getByTestId("login-a").click();
  await page.getByTestId("seed-a").click();
  await expect(page.getByTestId("ids")).not.toHaveText("none");
  const idsA = await page.getByTestId("ids").innerText();
  expect(idsA).not.toBe("none");

  await page.getByTestId("login-b").click();
  await expect(page.getByTestId("ids")).toHaveText("none");
  await expect(page.getByTestId("snapshot")).toHaveText("none");
});

test("logout clears guest cache and purges legacy unscoped key", async ({ page }) => {
  await mount(page);
  await page.getByTestId("login-a").click();
  await page.getByTestId("seed-a").click();
  await page.getByTestId("poison-legacy").click();
  await page.getByTestId("logout").click();
  await expect(page.getByTestId("ids")).toHaveText("none");
  await expect(page.getByTestId("legacy")).toHaveText("none");
  await expect(page.getByTestId("snapshot")).toHaveText("none");
});
