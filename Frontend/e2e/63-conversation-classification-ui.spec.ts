import { expect, test, type Page } from "@playwright/test";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";
import { buildInquiryHarness, mountInquiryHarness } from "./helpers/conversation-inquiry-harness";

test.beforeAll(buildInquiryHarness);
const row = (id: string, name = "Wesal Team", kind: string | null = "CustomerProvider") => ({
  conversationId: id, kind, hallId: "", hallName: "", otherParticipantId: `person-${id}`, otherParticipantName: name,
  createdAt: "2026-11-27T10:00:00Z", lastMessageAt: "2026-11-27T11:00:00Z", lastMessagePreview: `Preview ${id}`,
  messageCount: 1, unreadMessageCount: 3, isUnread: true,
});
const paged = (items: ReturnType<typeof row>[], page = 1, total = items.length) => ({
  items, pageNumber: page, pageSize: 100, totalCount: total, totalPages: Math.ceil(total / 100),
  hasNextPage: page * 100 < total, hasPreviousPage: page > 1,
});
type Fixture = { pages: Record<number, ReturnType<typeof paged>>; admin: { conversationId: string; createdAt: string } | null };
const fixture = (items = [row("customer-wesal"), row("customer-admin", "Admin")]): Fixture => ({
  pages: { 1: paged(items) }, admin: { conversationId: "actual-administration", createdAt: "2026-11-27T10:00:00Z" },
});

async function mount(page: Page, options: { data?: Fixture; role?: string; lang?: "ar" | "en"; surface?: "dashboard" | "page" | "widget"; hold?: boolean; pending?: string } = {}) {
  const { data = fixture(), role = "Photographer", lang = "ar", surface = "dashboard", hold = false, pending } = options;
  await mountInquiryHarness(page, `lang=${lang}&ignore-abort`);
  await page.evaluate(({ data, role, surface, hold, pending }) => {
    Object.assign(window, { inboxFixture: data, holdInbox: hold });
    // Browser fixture globals expose the real provider and mock only external I/O.
    const w = window as unknown as { login: (id: string, role: string) => void; updateUi: (patch: object) => void; inbox: { openInbox: () => void } };
    w.login("account-A", role);
    w.updateUi({ path: pending ? "/profile/account" : surface === "widget" ? "/discover" : "/profile/messages", dashboard: surface === "dashboard", pendingPhase: pending, role });
  }, { data, role, surface, hold, pending });
  if (surface === "widget" && !pending) await page.evaluate("inbox.openInbox()");
  if (!hold && !pending) await expect.poll(() => page.evaluate("inbox.inboxStatus")).toMatch(/^(ready|empty)$/);
}

const list = (page: Page) => page.getByTestId("professional-chat-inbox");
const idRow = (page: Page, id: string) => page.locator(`[data-testid="inbox-conversation"][data-conversation-id="${id}"]`);
const tab = (page: Page, kind: "customers" | "admin" | "all", lang: "ar" | "en" = "ar") =>
  list(page).getByRole("tab", { name: new RegExp((lang === "ar" ? ar : en)[`messages.professional.${kind === "customers" ? "filterCustomers" : kind === "admin" ? "filterAdmin" : "filterAll"}`]) });

for (const role of ["EventCoordinator", "Photographer"]) for (const lang of ["ar", "en"] as const) {
  test(`T12/T13/T14/T20 ${role} ${lang}: same-named customers and administrator stay in independent tabs`, async ({ page }) => {
    const sameName = (lang === "ar" ? ar : en)["owner.messages.admin"];
    await mount(page, { role, lang, data: fixture([row("customer-wesal", sameName), row("customer-admin", "Admin")]) });
    await expect(idRow(page, "customer-wesal")).toHaveCount(1); await expect(idRow(page, "customer-admin")).toHaveCount(1);
    await expect(idRow(page, "actual-administration")).toHaveCount(0);
    await expect(tab(page, "customers", lang)).toContainText("(2)");
    await expect(list(page).getByTestId("professional-chat-unread-total")).toHaveText("9");
    await tab(page, "admin", lang).click(); await expect(idRow(page, "actual-administration")).toHaveCount(1);
    await expect(idRow(page, "customer-wesal")).toHaveCount(0);
    await tab(page, "all", lang).click(); await expect(page.getByTestId("inbox-conversation")).toHaveCount(3);
    await expect(tab(page, "all", lang)).toContainText("(3)");
    expect(await page.evaluate("inbox.conversations.find(c=>c.conversationId==='customer-wesal').kind")).toBe("CustomerProvider");
    await idRow(page, "customer-wesal").click();
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("customer-wesal");
    await expect(page.getByTestId("message-thread").locator("header")).toContainText((lang === "ar" ? ar : en)["messages.role.customer"]);
    await expect(page.getByTestId("message-thread-body")).toContainText("Existing history customer-wesal");
  });
}

for (const surface of ["page", "widget"] as const) for (const role of ["EventCoordinator", "Photographer"]) {
  test(`T22 ${role} ${surface}: customer title, selection and header do not acquire administration branding`, async ({ page }) => {
    await mount(page, { surface, role }); await idRow(page, "customer-wesal").click();
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("customer-wesal");
    const header = page.getByTestId("message-thread").locator("header");
    await expect(header).toContainText("Wesal Team"); await expect(header).toContainText(ar["messages.role.customer"]);
    await expect(page.getByTestId("message-thread-body")).toContainText("Existing history customer-wesal");
    await page.evaluate("inbox.selectConversation('actual-administration')");
    await expect(header).toContainText(ar["messages.role.admin"]);
    await expect(page.getByTestId("message-thread-body")).toContainText("Existing history actual-administration");
  });
}

test("T10/T11 ambiguous legacy platform names remain visible as non-administration", async ({ page }) => {
  await mount(page, { data: fixture([row("ambiguous", "Wesal Team", null), row("unknown", "إدارة وصال", "FutureKind")]) });
  await expect(idRow(page, "ambiguous")).toHaveCount(1); await expect(idRow(page, "unknown")).toHaveCount(1);
  await tab(page, "admin").click(); await expect(page.getByTestId("inbox-conversation")).toHaveCount(1);
  await expect(idRow(page, "actual-administration")).toHaveCount(1);
});

test("T10 hall-less customer deep links without inbox metadata must not imply an administrator", async ({ page }) => {
  const data = fixture([]); data.admin = null;
  await mount(page, { data });
  await page.evaluate("updateUi({search:'conversation_id=unlisted-customer'})");
  await expect(page.getByTestId("message-thread-body")).toContainText("Existing history unlisted-customer");
  await expect(page.getByTestId("message-thread").locator("header")).not.toContainText(ar["messages.role.admin"]);
});

test("T15 a reserved-name customer on page two survives pagination, refresh and accurate totals", async ({ page }) => {
  const items = Array.from({ length: 100 }, (_, i) => row(`page1-${i}`, `Customer ${i}`));
  const data = fixture(items); data.pages[1] = paged(items, 1, 101); data.pages[2] = paged([row("page2-wesal", "Wesal Team")], 2, 101);
  await mount(page, { data }); await page.getByTestId("inbox-load-more").click();
  await expect(idRow(page, "page2-wesal")).toHaveCount(1); await expect(tab(page, "customers")).toContainText("(101)");
  await expect(page.getByTestId("inbox-load-more")).toHaveCount(0);
  await page.evaluate("inbox.refreshInbox()"); await expect(idRow(page, "page2-wesal")).toHaveCount(1);
  await tab(page, "all").click(); await expect(page.getByTestId("inbox-conversation")).toHaveCount(102);
  expect(await page.evaluate("inboxRequests.filter(r=>r.path==='/professional/conversations').map(r=>r.page)")).toEqual([1, 2, 1]);
});

for (const transition of ["login('account-B','Photographer')", "logout()", "logout();login('account-A','Photographer')"]) {
  test(`T16 delayed lists cannot leak classification after ${transition}`, async ({ page }) => {
    await mount(page, { hold: true });
    await expect.poll(() => page.evaluate("inboxRequests.filter(r=>r.path==='/professional/conversations').length")).toBe(1);
    await page.evaluate(transition);
    await page.evaluate("inboxRequests.find(r=>r.path==='/professional/conversations').succeed()");
    await expect(idRow(page, "customer-wesal")).toHaveCount(0);
    expect(await page.evaluate("inbox.conversations.some(c=>c.conversationId==='customer-wesal')")).toBe(false);
  });
}

test("T19 authoritative refresh can reclassify an existing ID without duplicate rows", async ({ page }) => {
  const data = fixture([row("changing")]); data.admin = null;
  await mount(page, { data }); await expect(idRow(page, "changing")).toHaveCount(1);
  await page.evaluate("inboxFixture.pages[1].items[0].kind='AdminAccount';inbox.refreshInbox()");
  await expect.poll(() => page.evaluate("inbox.conversations.find(c=>c.conversationId==='changing').kind")).toBe("AdminAccount");
  await expect(idRow(page, "changing")).toHaveCount(0); await tab(page, "admin").click();
  await expect(idRow(page, "changing")).toHaveCount(1); await expect(page.getByTestId("inbox-conversation")).toHaveCount(1);
});

test("T19/T20 concurrent read updates do not suppress authoritative refreshed classification", async ({ page }) => {
  const data = fixture([row("changing")]); data.admin = null;
  await mount(page, { data }); await idRow(page, "changing").click();
  await expect.poll(() => page.evaluate("reads.length")).toBeGreaterThan(0);
  await page.evaluate("holdInbox=true;inboxFixture.pages[1].items[0].kind='AdminAccount';inbox.refreshInbox()");
  await expect.poll(() => page.evaluate("inboxRequests.filter(r=>r.path==='/professional/conversations').length")).toBe(2);
  const before = await page.evaluate("reads.length") as number;
  await page.evaluate("histories['changing']=[{id:'new-message',senderUserId:'provider',senderName:'Provider',content:'New arrival during refresh',sentAt:'2026-11-27T12:00:00Z'}];inbox.retryThread()");
  await expect.poll(() => page.evaluate("reads.length")).toBeGreaterThan(before);
  await page.evaluate("inboxRequests.filter(r=>r.path==='/professional/conversations')[1].succeed()");
  await expect.poll(() => page.evaluate("inbox.conversations.find(c=>c.conversationId==='changing').kind")).toBe("AdminAccount");
  expect(await page.evaluate("inbox.conversations.filter(c=>c.conversationId==='changing').length")).toBe(1);
  expect(await page.evaluate("inbox.conversations[0].unreadMessageCount")).toBe(0);
});

for (const role of ["EventCoordinator", "Photographer"]) for (const pending of ["pending_review", "rejected", "needs_changes"]) {
  test(`T17/T18 ${role} ${pending}: real pending-account Contact Admin remains usable`, async ({ page }) => {
    await mount(page, { role, pending }); await page.getByTestId("pending-account-contact-admin").click();
    await expect.poll(() => page.evaluate("adminContacts.length")).toBe(1);
    await expect(page.getByTestId("message-thread-body")).toContainText("Existing history actual-administration");
    expect(await page.evaluate("inbox.selectedId")).toBe("actual-administration");
    await expect(page.getByTestId("message-thread").locator("header")).toContainText(ar["messages.role.admin"]);
  });
}

test("T21 classification preserves the selected inquiry, draft and exact offer dialog", async ({ page }) => {
  await mount(page);
  await page.evaluate("histories['customer-wesal']=[{id:'inquiry',senderUserId:'provider',senderName:'Provider',content:'Discuss this offer',sentAt:'2026-11-27T11:00:00Z',contextOfferId:'exact-offer',contextText:'Offer inquiry',contextItemAvailable:true}]");
  await idRow(page, "customer-wesal").click(); await page.locator("textarea").fill("Preserve this draft");
  await expect(page.getByTestId("product-inquiry-card")).toHaveAttribute("data-offer-id", "exact-offer");
  await page.getByTestId("product-inquiry-card").click();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer exact-offer");
  await page.keyboard.press("Escape"); await expect(page.locator("textarea")).toHaveValue("Preserve this draft");
  expect(await page.evaluate("inbox.selectedId")).toBe("customer-wesal");
});

for (const width of [390, 768, 1366]) test(`T12/T22 ${width}px: responsive classification does not duplicate or hide valid customer rows`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await mount(page);
  await expect(idRow(page, "customer-wesal")).toBeVisible(); await expect(tab(page, "customers")).toContainText("(2)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
