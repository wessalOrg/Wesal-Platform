import { expect, test } from "@playwright/test";

import { buildUnreadHarness, mountUnreadHarness } from "./helpers/unread-counter-harness";
import type { Page } from "@playwright/test";

test.beforeAll(buildUnreadHarness);

type Delivery = { conversationId: string; messageId: string; content: string; sentAt: string; senderUserId: string; unreadMessageCount?: number };
let sequence = 0;
function message(patch: Partial<Delivery> = {}): Delivery {
  return { conversationId: "chat-1", messageId: `unique-${++sequence}`, content: "Same text", senderUserId: "peer",
    sentAt: new Date(Date.UTC(2030, 0, 1) + sequence * 1000).toISOString(), ...patch };
}
async function emit(page: Page, payload: Delivery) {
  await page.evaluate(payload => {
    const w = window as unknown as { hubs: Array<{ state: string; emit: (name: string, value: unknown) => void }> };
    w.hubs.filter(h => h.state === "Connected").forEach(h => h.emit("MessageReceived", payload));
  }, payload);
}
const unread = (page: Page, id = "chat-1") => page.evaluate(id =>
  (window as unknown as { inbox: { conversations: Array<{ conversationId: string; unreadMessageCount: number }> } }).inbox.conversations.find(c => c.conversationId === id)?.unreadMessageCount, id);
const banner = (page: Page) => page.getByTestId("message-notification-banner");
async function ready(page: Page, query = "list&alerts") {
  await mountUnreadHarness(page, query);
  await expect.poll(() => page.evaluate("inbox.inboxStatus")).toMatch(/ready|idle/);
  await expect.poll(() => page.evaluate("hubs.some(h=>h.state==='Connected')")).toBe(true);
}

test("T02/T05 duplicate incoming ID without an absolute count must not increment unread twice", async ({ page }) => {
  await mountUnreadHarness(page, "list");
  await expect.poll(() => page.evaluate("inbox.conversations.length")).toBeGreaterThan(0);
  await page.evaluate("incoming('chat-1')");
  await expect.poll(() => page.evaluate("inbox.conversations.find(c=>c.conversationId==='chat-1').unreadMessageCount")).toBe(1);
  await page.evaluate("hubs.filter(h=>h.state==='Connected').forEach(h=>h.emit('MessageReceived',{conversationId:'chat-1',messageId:'event-'+total,senderUserId:'peer',content:'Incoming',sentAt:new Date().toISOString()}))");
  await expect.poll(() => page.evaluate("inbox.conversations.find(c=>c.conversationId==='chat-1').unreadMessageCount")).toBe(1);
});

test("T18 notifications from different conversations within eight seconds are independent", async ({ page }) => {
  await mountUnreadHarness(page);
  const count = await page.evaluate("(()=>{const input={type:'new_message',audience:'seeker',title:'Same sender',body:'Same text',toast:false};notificationStore.pushPlatformNotification({...input,metadata:{conversation_id:'X'}});notificationStore.pushPlatformNotification({...input,metadata:{conversation_id:'Y'}});return notificationStore.listPlatformNotifications().length})()");
  expect(count).toBe(2);
});

for (const hidden of [false, true]) {
  test(`T02/T04/T05 duplicate closed delivery, hidden=${hidden}`, async ({ page }) => {
    await ready(page); if (hidden) await page.evaluate("visibilityChange(false)");
    const before = await unread(page), payload = message();
    await emit(page, payload); await expect.poll(() => unread(page)).toBe(Number(before) + 1);
    const requests = await page.evaluate("countRequests.length");
    await emit(page, payload); await emit(page, { ...payload, unreadMessageCount: 999 });
    await expect.poll(() => unread(page)).toBe(Number(before) + 1);
    expect(await page.evaluate("countRequests.length")).toBe(requests);
    await expect(banner(page)).not.toContainText("2");
    expect(await page.evaluate("reads.length")).toBe(0);
  });
}

test("T01/T03/T17 thread, list and alert independently receive once; duplicate causes no read", async ({ page }) => {
  await ready(page); await page.evaluate("inbox.selectConversation('chat-1')");
  await expect.poll(() => page.evaluate("reads.length")).toBeGreaterThan(0);
  const payload = message(); await emit(page, payload);
  await expect.poll(() => page.evaluate("inbox.thread.messages.length")).toBe(2);
  await expect.poll(() => page.evaluate("reads.length")).toBeGreaterThan(1);
  const reads = await page.evaluate("reads.length");
  await emit(page, payload); await emit(page, payload);
  expect(await page.evaluate("inbox.thread.messages.length")).toBe(2);
  expect(await page.evaluate("inbox.thread.messages.map(m=>m.id)")).toContain(payload.messageId);
  expect(await page.evaluate("new Set(inbox.thread.messages.map(m=>m.id)).size")).toBe(2);
  expect(await page.evaluate("reads.length")).toBe(reads);
  await expect.poll(() => unread(page)).toBe(0); await expect(banner(page)).toHaveCount(0);
  await page.evaluate("inbox.closeInbox();updateUi({path:'/discover'})");
  await emit(page, payload); await expect(banner(page)).toHaveCount(0);
});

test("T06/T07/T09/T32 distinct IDs and identical text group; old duplicate cannot regress preview", async ({ page }) => {
  await ready(page); const before = await unread(page), first = message(), second = message({ content: "Newest text" });
  await emit(page, first); await emit(page, second); await emit(page, first);
  await expect.poll(() => unread(page)).toBe(Number(before) + 2);
  await expect(banner(page)).toContainText("2"); await expect(banner(page)).toContainText(second.content);
  expect(await page.evaluate("inbox.conversations[0].lastMessagePreview")).toBe(second.content);
});

test("T08/T33 same message ID in different conversations remains independent", async ({ page }) => {
  await ready(page); const before1 = await unread(page), before2 = await unread(page, "chat-2");
  const first = message(); await emit(page, first); await emit(page, { ...first, conversationId: "chat-2" });
  await expect.poll(() => unread(page)).toBe(Number(before1) + 1);
  await expect.poll(() => unread(page, "chat-2")).toBe(Number(before2) + 1);
  await expect(banner(page)).not.toContainText("2");
  expect(await page.evaluate("inbox.conversations[0].conversationId")).toBe("chat-2");
});

test("T10 reconnect replay cannot repeat grouped notification", async ({ page }) => {
  await ready(page); const payload = message(); await emit(page, payload);
  await page.evaluate("reconnect()"); await emit(page, payload);
  await expect(banner(page)).not.toContainText("2");
  expect(await unread(page)).toBe(3);
});

test("T11 REST snapshot already includes delivery: reconcile instead of incrementing", async ({ page }) => {
  await ready(page); const payload = message();
  await page.evaluate(payload => {
    const w = window as unknown as { rowOverrides: Record<string, unknown>; rowUnread: Record<number, number>; inbox: { refreshInbox: () => void } };
    w.rowOverrides[payload.conversationId] = { lastMessageAt: payload.sentAt, lastMessagePreview: payload.content };
    w.rowUnread[1] = 8; w.inbox.refreshInbox();
  }, payload);
  await expect.poll(() => unread(page)).toBe(8); await emit(page, payload); await emit(page, payload);
  await expect.poll(() => unread(page)).toBe(8);
  expect(await page.evaluate("inbox.conversations[0].lastMessagePreview")).toBe(payload.content);
});

test("T12 sender echo never increments incoming counts or banners", async ({ page }) => {
  await ready(page); const before = await unread(page); const calls = await page.evaluate("countRequests.length");
  const payload = message({ senderUserId: "A", unreadMessageCount: 999 });
  await emit(page, payload); await emit(page, payload);
  expect(await unread(page)).toBe(before); expect(await page.evaluate("countRequests.length")).toBe(calls);
  await expect(banner(page)).toHaveCount(0);
});

for (const sameAccount of [false, true]) {
  test(`T13/T14 continuous session isolation, sameAccount=${sameAccount}`, async ({ page }) => {
    await ready(page); const payload = message(); await emit(page, payload);
    await page.evaluate("logout()"); await expect(banner(page)).toHaveCount(0);
    await page.evaluate(id => (window as unknown as { login: (id: string) => void }).login(id), sameAccount ? "A" : "B");
    await expect.poll(() => page.evaluate("inbox.currentUserId")).toBe(sameAccount ? "A" : "B");
    await expect.poll(() => page.evaluate("inbox.conversations.length")).toBe(2);
    await emit(page, payload); await expect(banner(page)).toBeVisible();
    await expect.poll(() => unread(page)).toBe(3);
  });
}

for (const id of ["", "   "]) {
  test(`T15 invalid message identity ${JSON.stringify(id)} reconciles without invented bubble`, async ({ page }) => {
    await ready(page); const before = await page.evaluate("listRequests.length");
    await page.evaluate("rowUnread[1]=6"); await emit(page, message({ messageId: id }));
    await expect.poll(() => page.evaluate("listRequests.length")).toBeGreaterThan(Number(before));
    await expect.poll(() => unread(page)).toBe(6); await expect(banner(page)).toHaveCount(0);
  });
}

test("T16 FIFO is bounded, conversation-sensitive, cleared, and permits evicted replay", async ({ page }) => {
  await ready(page); const result = await page.evaluate(`(()=>{const l=createLedger();for(let i=0;i<10000;i++)l.accept('C','m'+i);
    const size=l.size(),duplicate=l.accept('C','m9999'),other=l.accept('D','m9999'),evicted=l.accept('C','m0');l.clear();return{size,duplicate,other,evicted,cleared:l.size()}})()`);
  expect(result).toEqual({ size: 2048, duplicate: "duplicate", other: "new", evicted: "new", cleared: 0 });
});

test("unidentified legacy deliveries never acquire a fabricated identity or crash the ledger", async ({ page }) => {
  await ready(page);
  expect(await page.evaluate("(()=>{const l=createLedger();return[undefined,null,42,{},''].map(id=>l.accept('C',id)).concat(l.size())})()"))
    .toEqual(["unknown", "unknown", "unknown", "unknown", "unknown", 0]);
});

for (const content of ["Your booking request for Hall on 2030-01-02 for the FirstPeriod period was rejected by the hall owner. Reason: Unavailable", "deposit of 100 ILS"]) {
  test(`booking-derived notifications run once across duplicate upserts: ${content.slice(0, 20)}`, async ({ page }) => {
    await ready(page); await page.evaluate("inbox.selectConversation('chat-1')");
    await expect.poll(() => page.evaluate("inbox.threadStatus")).toBe("ready");
    await page.evaluate("rememberBookings([{bookingId:'book-1',hallId:'hall-1',hallName:'Hall',date:'2030-01-02',period:'FirstPeriod',status:'Pending'}])");
    const payload = message({ content }); await emit(page, payload);
    await expect.poll(() => page.evaluate("bookingEvents.length")).toBe(1);
    await emit(page, payload); await emit(page, message());
    expect(await page.evaluate("bookingEvents.length")).toBe(1);
    expect(await page.evaluate("bookingEvents[0].bookingId")).toBe("book-1");
  });
}

test("same timestamp with independent IDs is reconciled without inventing server ordering", async ({ page }) => {
  await ready(page); const first = message(); await emit(page, first);
  await page.evaluate(payload => {
    const w = window as unknown as { rowOverrides: Record<string, unknown>; rowUnread: Record<number, number> };
    w.rowOverrides[payload.conversationId] = { lastMessageAt: payload.sentAt, lastMessagePreview: payload.content }; w.rowUnread[1] = 4;
  }, first);
  await emit(page, { ...first, messageId: "another-at-same-time" });
  await expect.poll(() => unread(page)).toBe(4); await expect(banner(page)).toContainText("2");
});

test("pending REST snapshot and realtime merge cannot count twice or regress the preview", async ({ page }) => {
  await ready(page); await page.evaluate("holdList=true;inbox.refreshInbox()");
  await expect.poll(() => page.evaluate("heldLists.length")).toBe(1);
  const payload = message({ content: "Newer than pending snapshot" }); await emit(page, payload);
  await expect.poll(() => unread(page)).toBe(3);
  await page.evaluate("holdList=false;heldLists[0]()"); await emit(page, payload);
  await expect.poll(() => unread(page)).toBe(3);
  expect(await page.evaluate("inbox.conversations[0].lastMessagePreview")).toBe(payload.content);
});

test("grouping keeps the existing 4500ms boundary and duplicates do not extend it", async ({ page }) => {
  const time = Date.UTC(2026, 10, 28); await page.clock.setFixedTime(time);
  await ready(page); const first = message(); await emit(page, first);
  await page.clock.setFixedTime(time + 4499); await emit(page, message()); await expect(banner(page)).toContainText("2");
  await page.clock.setFixedTime(time + 8999); await emit(page, first); await emit(page, message());
  await expect(banner(page)).not.toContainText("2");
});
