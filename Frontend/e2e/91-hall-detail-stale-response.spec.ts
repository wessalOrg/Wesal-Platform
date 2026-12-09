import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import path from "node:path";

/**
 * ISS-RACE-003 / ISS-RACE-004: stale hall detail responses must not overwrite newer state.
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
import { useAdminHallDetail } from "./src/hooks/useAdminHallDetail";
import { useHallDetails } from "./src/hooks/useHallDetails";

const delays = new Map();
window.__setDelay = (id, ms) => { delays.set(String(id), ms); };
window.__calls = [];

function AdminProbe() {
  const [hallId, setHallId] = useState("hall-a");
  const { hall, status } = useAdminHallDetail(hallId);
  return (
    <div>
      <button type="button" data-testid="admin-to-b" onClick={() => setHallId("hall-b")}>B</button>
      <div data-testid="admin-status">{status}</div>
      <div data-testid="admin-id">{hall?.id || ""}</div>
    </div>
  );
}

function QuietProbe() {
  const [hallId, setHallId] = useState("hall-a");
  const { hall, refreshQuiet, state } = useHallDetails(hallId);
  useEffect(() => {
    if (state.phase === "ready" && hallId === "hall-a") {
      refreshQuiet();
      setHallId("hall-b");
    }
  }, [state.phase, hallId, refreshQuiet]);
  return (
    <div>
      <div data-testid="quiet-phase">{state.phase}</div>
      <div data-testid="quiet-id">{hall?.id || ""}</div>
    </div>
  );
}

function App() {
  const [mode, setMode] = useState("admin");
  return (
    <div>
      <button type="button" data-testid="mode-admin" onClick={() => setMode("admin")}>admin</button>
      <button type="button" data-testid="mode-quiet" onClick={() => setMode("quiet")}>quiet</button>
      {mode === "admin" ? <AdminProbe /> : <QuietProbe />}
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
          name: "hall-stubs",
          setup(b) {
            b.onResolve({ filter: /^@\/services\/admin-halls$/ }, () => ({
              path: "admin-halls-stub",
              namespace: "admin",
            }));
            b.onLoad({ filter: /.*/, namespace: "admin" }, () => ({
              contents: `export async function fetchAdminHallDetail(id) {
  window.__calls.push("admin:" + id);
  const ms = window.__setDelay && (window.__delays?.get?.(id) ?? (id === "hall-a" ? 120 : 20));
  await new Promise((r) => setTimeout(r, typeof ms === "number" ? ms : (id === "hall-a" ? 120 : 20)));
  return { id, status: "Approved", approvalBadge: "Approved", adminLocked: false, systemLocked: false, lockBadgeVisible: false, paymentStatus: "Paid", cycleStart: null, cycleEnd: null, daysRemaining: null };
}`,
              loader: "ts",
              resolveDir: process.cwd(),
            }));
            b.onResolve({ filter: /^@\/services\/halls$/ }, () => ({
              path: "halls-stub",
              namespace: "halls",
            }));
            b.onLoad({ filter: /.*/, namespace: "halls" }, () => ({
              contents: `export async function fetchHallDetails(id) {
  window.__calls.push("hall:" + id);
  const slow = id === "hall-a";
  await new Promise((r) => setTimeout(r, slow ? 150 : 30));
  return { status: "ok", hall: { id, isActive: true, name: id } };
}`,
              loader: "ts",
              resolveDir: process.cwd(),
            }));
            b.onResolve({ filter: /^@\/components\/auth\/AuthProvider$/ }, () => ({
              path: "auth-stub",
              namespace: "auth",
            }));
            b.onLoad({ filter: /.*/, namespace: "auth" }, () => ({
              contents: `export function useAuth() {
  return { session: { isAuthenticated: true }, status: "ready" };
}`,
              loader: "ts",
              resolveDir: process.cwd(),
            }));
          },
        },
      ],
      alias: {
        "@/hooks/useAdminHallDetail": path.resolve("src/hooks/useAdminHallDetail.ts"),
        "@/hooks/useHallDetails": path.resolve("src/hooks/useHallDetails.ts"),
        "@/types/admin-halls": path.resolve("src/types/admin-halls.ts"),
        "@/types/hall": path.resolve("src/types/hall.ts"),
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
}

test("admin hall detail ignores stale response after rapid hallId switch", async ({ page }) => {
  await mount(page);
  await expect(page.getByTestId("admin-status")).toBeVisible();
  // Switch quickly while hall-a is still in flight.
  await page.getByTestId("admin-to-b").click();
  await expect(page.getByTestId("admin-status")).toHaveText("ready", { timeout: 5000 });
  await expect(page.getByTestId("admin-id")).toHaveText("hall-b");
  await page.waitForTimeout(200);
  await expect(page.getByTestId("admin-id")).toHaveText("hall-b");
});

test("quiet hall refresh from prior hallId does not overwrite the current hall", async ({
  page,
}) => {
  await mount(page);
  await page.getByTestId("mode-quiet").click();
  await expect(page.getByTestId("quiet-phase")).toHaveText("ready", { timeout: 5000 });
  await expect(page.getByTestId("quiet-id")).toHaveText("hall-b");
  await page.waitForTimeout(250);
  await expect(page.getByTestId("quiet-id")).toHaveText("hall-b");
});
