import { expect, test } from "@playwright/test";
import { buildUnreadHarness, countRequests, expectCount, mountUnreadHarness, resolveCount } from "./helpers/unread-counter-harness";

test.beforeAll(buildUnreadHarness);

for (const role of ["EventCoordinator", "Photographer"]) {
  test(`T01/T02 ${role}: header uses the aggregate beyond the first loaded page`, async ({ page }) => {
    await mountUnreadHarness(page, `list&role=${role}`); await expectCount(page, 41);
    await expect(page.getByTestId("professional-chat-unread-total")).toHaveText("41");
    expect(await page.evaluate("inbox.conversations.length")).toBe(101);
  });
}

test("T14/T16 original A response 99 cannot replace the new A session value 3", async ({ page }) => {
  await mountUnreadHarness(page, "held&ignore-abort"); await countRequests(page, 1);
  await page.evaluate("login('B')"); await countRequests(page, 2);
  await page.evaluate("login('A')"); await countRequests(page, 3);
  await resolveCount(page, 2, 3); await expectCount(page, 3);
  await resolveCount(page, 0, 99); await expectCount(page, 3);
});

test("T03/T04 loading later pages keeps the global and professional header aggregate unchanged", async ({ page }) => {
  await mountUnreadHarness(page, "list&role=Photographer"); await expectCount(page, 41);
  const initialPages = await page.evaluate("[...pageRequests]") as number[];
  await page.getByTestId("inbox-load-more").click();
  await expect.poll(() => page.evaluate("inbox.conversations.length")).toBe(201);
  await expect(page.getByTestId("professional-chat-unread-total")).toHaveText("41");
  await expect(page.getByTestId("navbar-messages-trigger")).toHaveAttribute("aria-label", /41/);
  expect(await page.evaluate("pageRequests")).toEqual([...initialPages, 2]);
  expect(await page.evaluate("countRequests.filter(r=>r.path==='/professional/conversations/unread-count').length")).toBe(1);
});

test("T05 a message in an unloaded conversation reconciles without fetching more inbox pages", async ({ page }) => {
  await mountUnreadHarness(page, "list&role=EventCoordinator"); await expectCount(page, 41);
  const initialPages = await page.evaluate("[...pageRequests]");
  await page.evaluate("incoming('chat-201')"); await expectCount(page, 42);
  await expect(page.getByTestId("professional-chat-unread-total")).toHaveText("42");
  expect(await page.evaluate("pageRequests")).toEqual(initialPages);
});

test("T06 active reading reconciles the row and aggregate via the existing read API", async ({ page }) => {
  await mountUnreadHarness(page, "list&role=Photographer"); await expectCount(page, 41);
  await page.evaluate("inbox.openInbox('chat-1')");
  await expect.poll(() => page.evaluate("reads.includes('chat-1')")).toBe(true); await expectCount(page, 39);
  await expect.poll(() => page.evaluate("inbox.conversations.find(r=>r.conversationId==='chat-1').unreadMessageCount")).toBe(0);
});

test("T07 selecting a parked conversation cannot clear the aggregate", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41); await page.evaluate("inbox.selectConversation('chat-1')");
  await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("chat-1");
  await expectCount(page, 41); expect(await page.evaluate("reads")).toEqual([]);
});

test("T08 customer and administration scopes are added once; totals are never derived from rows", async ({ page }) => {
  await mountUnreadHarness(page, "list&role=EventCoordinator"); await expectCount(page, 41);
  expect(await page.evaluate("({customers:customerTotal,admin:adminTotal})")).toEqual({ customers: 37, admin: 4 });
  await page.getByRole("tab", { name: /الإدارة/ }).click(); await expectCount(page, 41);
  await expect(page.getByTestId("professional-chat-unread-total")).toHaveText("41");
});

test("T09 unavailable aggregate stays unknown and does not masquerade as zero", async ({ page }) => {
  await mountUnreadHarness(page, "fail");
  await expect.poll(() => page.evaluate("Boolean(counters.one.error)")).toBe(true);
  expect(await page.evaluate("counters.one.ready")).toBe(false);
  await expect(page.getByTestId("navbar-messages-unread")).toHaveCount(0);
  await expect(page.getByTestId("navbar-messages-trigger")).toHaveAttribute("aria-label", /تعذر/);
  await page.evaluate("failCounts=false;void refresh()"); await expectCount(page, 41);
});

test("T09 a failed administration aggregate cannot produce a partial professional total", async ({ page }) => {
  await mountUnreadHarness(page, "list&role=Photographer&admin-fail");
  await expect.poll(() => page.evaluate("Boolean(counters.one.error)")).toBe(true);
  expect(await page.evaluate("counters.one.ready")).toBe(false);
  await expect(page.getByTestId("professional-chat-unread-total")).toHaveText("—");
  await page.evaluate("failAdmin=0;void refresh()"); await expectCount(page, 41);
});

test("a documented absent admin thread contributes zero; a malformed aggregate does not", async ({ page }) => {
  await mountUnreadHarness(page, "role=Photographer&admin-absent"); await expectCount(page, 37);
  await page.evaluate("holdCounts=true;void refresh()");
  await expect.poll(() => page.evaluate("countRequests.filter(r=>r.path.includes('professional')).length")).toBe(2);
  await page.evaluate("countRequests.filter(r=>r.path.includes('professional')).at(-1).raw({})");
  await page.evaluate("countRequests.filter(r=>r.path.includes('admin-account')).at(-1).reject(404)");
  await expect.poll(() => page.evaluate("Boolean(counters.one.error)")).toBe(true); await expectCount(page, 37);
});

test("T10 an inbox refresh failure leaves the independent current aggregate intact", async ({ page }) => {
  await mountUnreadHarness(page, "list&role=Photographer"); await expectCount(page, 41);
  await page.evaluate("failList=true;inbox.refreshInbox()");
  await expect.poll(() => page.evaluate("Boolean(inbox.pagination.error)")).toBe(true); await expectCount(page, 41);
  await expect(page.getByTestId("professional-chat-unread-total")).toHaveText("41");
});

test("T11 reconnect revalidates even when the messaging panel is closed", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41); await countRequests(page, 1);
  await page.evaluate("total=3;reconnect()"); await expectCount(page, 3); await countRequests(page, 2);
  expect(await page.evaluate("inbox.isOpen")).toBe(false);
});

test("T12 hidden incoming messages update counts without triggering a read", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41); await page.evaluate("inbox.openInbox('chat-1')"); await expectCount(page, 39);
  const before = await page.evaluate("reads.length");
  await page.evaluate("visibilityChange(false);incoming('chat-1')"); await expectCount(page, 40);
  expect(await page.evaluate("reads.length")).toBe(before);
  await page.evaluate("visibilityChange(true)"); await expectCount(page, 39);
});

test("T13 late A data cannot replace B's current count", async ({ page }) => {
  await mountUnreadHarness(page, "held&ignore-abort"); await countRequests(page, 1);
  await page.evaluate("login('B')"); await countRequests(page, 2);
  await resolveCount(page, 1, 3); await expectCount(page, 3); await resolveCount(page, 0, 99); await expectCount(page, 3);
  expect(await page.evaluate("countRequests[0].aborted")).toBe(true);
});

test("T15/T19 logout and identical-token login invalidate the previous continuous session", async ({ page }) => {
  await mountUnreadHarness(page, "held&ignore-abort"); await countRequests(page, 1);
  await page.evaluate("logout();login('A')"); await countRequests(page, 2);
  await resolveCount(page, 1, 3); await expectCount(page, 3); await resolveCount(page, 0, 99); await expectCount(page, 3);
  expect(await page.evaluate("countRequests[0].aborted")).toBe(true);
});

test("T17 old errors cannot affect the new session's pending state", async ({ page }) => {
  await mountUnreadHarness(page, "held&ignore-abort"); await countRequests(page, 1);
  await page.evaluate("login('B')"); await countRequests(page, 2); await page.evaluate("countRequests[0].reject()");
  expect(await page.evaluate("counters.one.error")).toBe(null);
  expect(await page.evaluate("counters.one.refreshing")).toBe(true);
  await resolveCount(page, 1, 3); await expectCount(page, 3);
});

test("T18 old finally cannot release B's lock or dispatch duplicate concurrent requests", async ({ page }) => {
  await mountUnreadHarness(page, "held&ignore-abort"); await countRequests(page, 1);
  await page.evaluate("login('B')"); await countRequests(page, 2); await resolveCount(page, 0, 99);
  await page.evaluate("void refresh();void refresh();void counters.two.refresh()"); await countRequests(page, 2);
  expect(await page.evaluate("counters.one.refreshing")).toBe(true);
  await resolveCount(page, 1, 8); await countRequests(page, 3);
  expect(await page.evaluate("counters.one.ready")).toBe(false);
  await resolveCount(page, 2, 3); await expectCount(page, 3);
});

test("T20 overlapping refresh callers serialize and supersede the older snapshot", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41);
  await page.evaluate("holdCounts=true;void refresh()"); await countRequests(page, 2);
  await page.evaluate("void refresh();void refresh();void refresh()"); await countRequests(page, 2);
  await resolveCount(page, 1, 99); await countRequests(page, 3); await expectCount(page, 41);
  await resolveCount(page, 2, 3); await expectCount(page, 3); await countRequests(page, 3);
});

test("T21 a newer complete snapshot survives an older REST response until reconciliation", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41);
  await page.evaluate("holdCounts=true;void refresh()"); await countRequests(page, 2);
  await page.evaluate("pushCount(3)"); await expectCount(page, 3);
  await resolveCount(page, 1, 99); await countRequests(page, 3); await expectCount(page, 3);
  await resolveCount(page, 2, 3); await expectCount(page, 3);
});

test("raw realtime totals with unspecified scope trigger REST reconciliation, not category mixing", async ({ page }) => {
  await mountUnreadHarness(page, "role=Photographer"); await expectCount(page, 41);
  await page.evaluate("customerTotal=2;adminTotal=1;hubs.filter(h=>h.state==='Connected').forEach(h=>h.emit('UnreadCountsUpdated',{totalUnreadCount:999}))");
  await expectCount(page, 3);
});

test("T22 last-consumer unmount aborts pending work; remount starts independently", async ({ page }) => {
  await mountUnreadHarness(page, "held&ignore-abort"); await countRequests(page, 1);
  await page.evaluate("updateUi({mounted:false})"); await expect(page.getByTestId("counter-one")).toHaveCount(0);
  expect(await page.evaluate("countRequests[0].aborted")).toBe(true);
  await page.evaluate("updateUi({mounted:true})"); await countRequests(page, 2);
  await resolveCount(page, 0, 99); expect(await page.evaluate("counters.one.ready")).toBe(false);
  await resolveCount(page, 1, 3); await expectCount(page, 3);
});

test("T23 StrictMode consumers share a single request and realtime invalidation", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41); await countRequests(page, 1);
  await page.evaluate("incoming()"); await expectCount(page, 42); await countRequests(page, 2);
  await page.evaluate("incoming('chat-2',true)"); await expectCount(page, 42); await countRequests(page, 2);
});

test("T24 a failed current refresh retains its valid count and supports retry", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41);
  await page.evaluate("failCounts=true;void refresh()"); await expect.poll(() => page.evaluate("Boolean(counters.one.error)")).toBe(true);
  await expectCount(page, 41);
  await page.evaluate("failCounts=false;total=3;void counters.one.refresh()"); await expectCount(page, 3);
  expect(await page.evaluate("counters.one.error")).toBe(null);
});

test("T25 an old reconnect callback cannot revalidate the next account", async ({ page }) => {
  await mountUnreadHarness(page); await expectCount(page, 41);
  await page.evaluate("window.oldHub=hubs.find(h=>h.state==='Connected');login('B')"); await expectCount(page, 41);
  const before = await page.evaluate("countRequests.length"); await page.evaluate("oldHub.reconnect()");
  expect(await page.evaluate("countRequests.length")).toBe(before);
});

for (const bad of ["{}", "{unreadCount:null}", "{unreadCount:-1}", "{unreadCount:1.5}"]) {
  test(`malformed aggregate ${bad} remains unknown instead of confirmed zero`, async ({ page }) => {
    await mountUnreadHarness(page, "held"); await countRequests(page, 1); await page.evaluate(`countRequests[0].raw(${bad})`);
    await expect.poll(() => page.evaluate("Boolean(counters.one.error)")).toBe(true);
    expect(await page.evaluate("counters.one.ready")).toBe(false);
  });
}

for (const lang of ["ar", "en"]) {
  for (const width of [390, 768, 1366]) {
    test(`${lang} professional aggregate at ${width}px keeps direction and complete API totals`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 }); await mountUnreadHarness(page, `list&role=Photographer&lang=${lang}`); await expectCount(page, 41);
      await expect(page.getByTestId("professional-chat-unread-total")).toHaveText("41");
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    });
  }
}
