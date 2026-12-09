import { expect, test, type Page } from "@playwright/test";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";
import { buildInquiryHarness, mountInquiryHarness, settleInquiry, startInquiry } from "./helpers/conversation-inquiry-harness";

test.beforeAll(buildInquiryHarness);

const inquiry = (id: string, kind: "post" | "offer", hour = 10, available = true) => ({
  id: `message-${id}`, senderUserId: "provider", senderName: "Provider", content: `Inquiry ${id}`,
  sentAt: `2026-11-27T${hour}:00:00Z`, contextPostId: kind === "post" ? id : null,
  contextOfferId: kind === "offer" ? id : null, contextTitle: `Title ${id}`, contextText: `Text ${id}`,
  contextImageUrl: null, contextOwnerUserId: `owner-${id}`, contextItemAvailable: available,
});

async function mount(page: Page, query = "", rows = [inquiry("A", "post"), inquiry("B", "post", 11)]) {
  await mountInquiryHarness(page, query);
  await page.evaluate(rows => Object.assign(window, { histories: { "old-thread": rows, "new-thread": [{
    ...rows[0], id: "message-C", contextPostId: null, contextOfferId: "C", contextText: "Text C", contextTitle: "Title C",
  }] } }), rows);
}

async function open(page: Page, id = "old-thread") {
  await page.evaluate(id => (window as unknown as { inbox: { openInbox: (id: string) => void } }).inbox.openInbox(id), id);
  await expect(page.getByTestId("product-inquiry-card").last()).toBeVisible();
}

const pinned = (page: Page) => page.getByTestId("product-inquiry-card").last();
const dialog = (page: Page) => page.getByTestId("professional-offer-details");

for (const [first, last] of [["post", "offer"], ["offer", "post"]] as const) {
  test(`T03/T04/T05 ${first} then ${last}: UI keeps the latest inquiry despite subsequent ordinary text`, async ({ page }) => {
    await mount(page, "", [inquiry("A", first), inquiry("B", last, 11)]);
    await page.evaluate("histories['old-thread'].push({id:'ordinary',senderUserId:'provider',senderName:'Provider',content:'Ordinary text after the inquiry',sentAt:'2026-11-27T12:00:00Z'})");
    await open(page);
    await expect(pinned(page)).toHaveAttribute(last === "post" ? "data-post-id" : "data-offer-id", "B");
    await expect(pinned(page)).toContainText("Text B");
    expect(await pinned(page).evaluate(node => node.closest("a")?.getAttribute("href"))).toBe(last === "post" ? "/posts/B" : "/posts-and-offers?offer=B");
    await expect(page.getByTestId("historical-inquiry-card")).toHaveCount(2);
    await expect(page.getByTestId("message-thread-body")).toContainText("Ordinary text after the inquiry");
  });
}

test("T02/T06/T07 reopening uses latest inquiry and preserves every historical reference", async ({ page }) => {
  await mount(page); await open(page);
  await expect(pinned(page)).toHaveAttribute("data-post-id", "B");
  const history = page.getByTestId("historical-inquiry-card");
  await expect(history).toHaveCount(2);
  await expect(history.nth(0)).toHaveAttribute("data-post-id", "A");
  await expect(history.nth(1)).toHaveAttribute("data-post-id", "B");
  await expect(page.getByTestId("message-thread-body")).toContainText("Inquiry A");
  await expect(page.getByTestId("message-thread-body")).toContainText("Inquiry B");
  await page.evaluate("inbox.closeInbox()"); await open(page);
  await expect(pinned(page)).toHaveAttribute("data-post-id", "B");
});

test("T10/T13 current explicit inquiry wins even if refreshed history still references old content", async ({ page }) => {
  await mount(page); await open(page);
  await startInquiry(page, "offer", "current-offer"); await settleInquiry(page, 0);
  await expect(pinned(page)).toHaveAttribute("data-offer-id", "current-offer");
  await expect(pinned(page)).not.toContainText("Text B");
  await page.evaluate("inbox.retryThread()");
  await expect.poll(() => page.evaluate("getCalls.filter(p=>p.endsWith('/messages')).length")).toBeGreaterThan(1);
  await expect(pinned(page)).toHaveAttribute("data-offer-id", "current-offer");
  await expect(page.getByTestId("historical-inquiry-card")).toHaveCount(2);
});

test("T08 switching conversations clears explicit context and restores each thread's history", async ({ page }) => {
  await mount(page); await startInquiry(page, "post", "explicit-A"); await settleInquiry(page, 0);
  await expect(pinned(page)).toHaveAttribute("data-post-id", "explicit-A");
  await page.evaluate("inbox.selectConversation('new-thread')");
  await expect(pinned(page)).toHaveAttribute("data-offer-id", "C");
  expect(await page.evaluate("context()")).toBeNull();
  await page.evaluate("inbox.selectConversation('old-thread')");
  await expect(pinned(page)).toHaveAttribute("data-post-id", "B");
});

for (const transition of ["login('account-B')", "logout()", "logout();login('account-A')"]) {
  test(`T09 ${transition} invalidates explicit context immediately`, async ({ page }) => {
    await mount(page); await startInquiry(page, "post", "account-A-post"); await settleInquiry(page, 0);
    await expect(pinned(page)).toHaveAttribute("data-post-id", "account-A-post");
    await page.evaluate(transition);
    await expect(page.getByTestId("product-inquiry-card")).toHaveCount(0);
    expect(await page.evaluate("context()")).toBeNull();
  });
}

test("T10 late successful old inquiry cannot overwrite the newer explicit context", async ({ page }) => {
  await mount(page, "ignore-abort"); await startInquiry(page, "post", "old-A");
  await startInquiry(page, "offer", "new-B", "two"); await settleInquiry(page, 1);
  await expect(pinned(page)).toHaveAttribute("data-offer-id", "new-B");
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(2);
  await expect(pinned(page)).toHaveAttribute("data-offer-id", "new-B");
  expect(await page.evaluate("context().target")).toEqual({ kind: "offer", id: "new-B" });
});

test("T11 unavailable current content stays pinned with no link to old content", async ({ page }) => {
  await mount(page, "", [inquiry("A", "post"), inquiry("B", "offer", 11, false)]); await open(page);
  await expect(pinned(page)).toHaveAttribute("data-offer-id", "B");
  await expect(pinned(page)).toContainText(ar["messages.inquiry.unavailable"]);
  expect(await pinned(page).evaluate(node => node.closest("a"))).toBeNull();
  await expect(page.getByTestId("historical-inquiry-card")).toHaveCount(2);
});

test("T12 incomplete optional context displays a working exact post link", async ({ page }) => {
  await mount(page, "", [{ ...inquiry("A", "post"), contextTitle: "", contextText: "", contextOwnerUserId: "" }]); await open(page);
  await expect(pinned(page)).toHaveAttribute("data-post-id", "A");
  await expect(pinned(page).locator("img")).toHaveCount(0);
  await expect(page.getByRole("link", { name: ar["messages.linkedPost.view"], exact: true })).toHaveAttribute("href", "/posts/A");
});

test("T14 ambiguous timestamps preserve historical cards without guessing a pinned target", async ({ page }) => {
  await mount(page, "", [inquiry("A", "post"), { ...inquiry("B", "offer", 11), sentAt: "" }]);
  await page.evaluate("inbox.openInbox('old-thread')");
  await expect(page.getByTestId("historical-inquiry-card")).toHaveCount(2);
  await expect(page.getByTestId("product-inquiry-card")).toHaveCount(0);
});

test("T15/T16/T27 exact offer outside feed opens in place and preserves draft, history and reading context", async ({ page }) => {
  await mount(page, "", [inquiry("offer-301", "offer")]); await open(page);
  await page.locator("textarea").fill("Keep my conversation draft");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe("old-thread");
  await pinned(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer offer-301");
  expect(await page.evaluate("offerCalls.map(c=>c.id)")).toEqual(["offer-301"]);
  expect(await page.evaluate("getCalls.some(p=>p==='/offers'||p==='/discover')")).toBe(false);
  await expect.poll(() => page.evaluate("view().conversationId")).toBeNull();
  await page.keyboard.press("Escape"); await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator("textarea")).toHaveValue("Keep my conversation draft");
  await expect(page.getByTestId("message-thread-body")).toContainText("Inquiry offer-301");
  await expect.poll(() => page.evaluate("view().conversationId")).toBe("old-thread");
});

test("T17 historical offer cards open their own IDs rather than the pinned ID", async ({ page }) => {
  await mount(page, "", [inquiry("offer-A", "offer"), inquiry("offer-B", "offer", 11)]); await open(page);
  await page.getByTestId("historical-inquiry-card").first().click();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer offer-A");
  await page.keyboard.press("Escape"); await pinned(page).click();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer offer-B");
  expect(await page.evaluate("offerCalls.map(c=>c.id)")).toEqual(["offer-A", "offer-B"]);
});

test("T18 contextual post navigation still opens the correct post route", async ({ page }) => {
  await mount(page); await open(page);
  await page.route("**/posts/B", route => route.fulfill({ contentType: "text/html", body: "<main>Exact post B destination</main>" }));
  const link = page.getByRole("link", { name: ar["messages.linkedPost.view"], exact: true });
  await expect(link).toHaveAttribute("href", "/posts/B"); await link.click();
  await expect(page).toHaveURL("http://localhost:3000/posts/B");
});

test("T19 actual legacy Discover redirect preserves the offer ID and opens exact details", async ({ page }) => {
  await mount(page);
  await page.evaluate("updateUi({path:'/discover',search:'offer=legacy-offer&filter=Offers',contentPage:true})");
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer legacy-offer");
  expect(await page.evaluate("navigations")).toContain("/posts-and-offers?offer=legacy-offer");
  expect(await page.evaluate("offerCalls.every(c=>c.id==='legacy-offer')")).toBe(true);
});

test("T20 supported deep link independently retrieves exact offer and closing preserves other query parameters", async ({ page }) => {
  await mount(page);
  await page.evaluate("updateUi({path:'/posts-and-offers',search:'offer=deep-offer&q=keep',contentPage:true})");
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer deep-offer");
  await page.keyboard.press("Escape"); await expect(dialog(page)).toHaveCount(0);
  expect(await page.evaluate("ui.search")).toBe("q=keep");
});

for (const status of [401, 403, 404, 500]) {
  test(`T22/T23 HTTP ${status} displays localized safe feedback without unrelated content`, async ({ page }) => {
    await mount(page, "", [inquiry("bad-offer", "offer")]);
    await page.evaluate(status => Object.assign(window, { offerErrors: { "bad-offer": status } }), status); await open(page); await pinned(page).click();
    await expect(dialog(page).getByRole("alert")).toHaveText(ar[status === 404 ? "offers.errors.notFound" : status === 500 ? "offers.errors.loadFailed" : "offers.errors.unavailable"]);
    await expect(page.getByTestId("professional-offer-full-text")).toHaveCount(0);
    await expect(dialog(page)).not.toContainText("Technical backend detail");
    await page.keyboard.press("Escape"); await expect(pinned(page)).toHaveAttribute("data-offer-id", "bad-offer");
  });
}

test("T23 failed retrieval retries the same ID and returns the exact offer", async ({ page }) => {
  await mount(page, "", [inquiry("retry-offer", "offer")]);
  await page.evaluate("offerErrors['retry-offer']=500"); await open(page); await pinned(page).click();
  await expect(dialog(page).getByRole("alert")).toBeVisible(); await page.evaluate("delete offerErrors['retry-offer']");
  await dialog(page).getByRole("button", { name: ar["common.retry"], exact: true }).click();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer retry-offer");
  expect(await page.evaluate("offerCalls.map(c=>c.id)")).toEqual(["retry-offer", "retry-offer"]);
});

test("T23 network failure provides retry without exposing transport details", async ({ page }) => {
  await mount(page, "", [inquiry("network-offer", "offer")]); await page.evaluate("deferOffers=true"); await open(page); await pinned(page).click();
  await expect.poll(() => page.evaluate("offerCalls.length")).toBe(1); await page.evaluate("offerCalls[0].fail(0)");
  await expect(dialog(page).getByRole("alert")).toHaveText(ar["offers.errors.loadFailed"]);
  await dialog(page).getByRole("button", { name: ar["common.retry"], exact: true }).click();
  await expect.poll(() => page.evaluate("offerCalls.length")).toBe(2); await page.evaluate("offerCalls[1].succeed()");
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer network-offer");
});

test("T21 an offer expiring while details are open becomes unavailable automatically", async ({ page }) => {
  await mount(page, "", [inquiry("timed-offer", "offer")]);
  await page.clock.install({ time: new Date("2030-01-01T00:00:00Z") }); await page.clock.pauseAt(new Date("2030-01-01T00:00:01Z"));
  await page.evaluate("offers['timed-offer']={id:'timed-offer',content:'Before expiration',oldPrice:200,offerPrice:100,startsAt:'2020-01-01T00:00:00Z',endsAt:'2030-01-01T00:00:05Z',images:[]}");
  await page.evaluate("inbox.openInbox('old-thread')"); await page.clock.runFor(1);
  await expect(pinned(page)).toBeVisible(); await pinned(page).click();
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Before expiration");
  await page.clock.runFor(5000);
  await expect(dialog(page).getByRole("alert")).toHaveText(ar["offers.errors.unavailable"]);
  await expect(page.getByTestId("professional-offer-full-text")).toHaveCount(0);
});

for (const kind of ["expired", "stopped", "scheduled"]) {
  test(`T21/T22 ${kind} offers never display active public details`, async ({ page }) => {
    await mount(page, "", [inquiry("unavailable-offer", "offer")]);
    await page.evaluate(kind => Object.assign(window, { offers: { "unavailable-offer": {
      id: "unavailable-offer", ownerUserId: "provider", content: "Must not show", oldPrice: 200, offerPrice: 100, images: [],
      startsAt: kind === "scheduled" ? "2098-01-01T00:00:00Z" : "2020-01-01T00:00:00Z",
      endsAt: kind === "expired" ? "2021-01-01T00:00:00Z" : "2099-01-01T00:00:00Z",
      stoppedAt: kind === "stopped" ? "2026-01-01T00:00:00Z" : null,
    } } }), kind);
    await open(page); await pinned(page).click();
    await expect(dialog(page).getByRole("alert")).toHaveText(ar["offers.errors.unavailable"]);
    await expect(page.getByTestId("professional-offer-full-text")).toHaveCount(0);
  });
}

test("T23 a response with the wrong offer ID cannot display unrelated content", async ({ page }) => {
  await mount(page, "", [inquiry("requested", "offer")]); await page.evaluate("deferOffers=true"); await open(page); await pinned(page).click();
  await expect.poll(() => page.evaluate("offerCalls.length")).toBe(1);
  await page.evaluate("offerCalls[0].succeed({id:'different',content:'Wrong content',startsAt:'2020-01-01T00:00:00Z',endsAt:'2099-01-01T00:00:00Z'})");
  await expect(dialog(page).getByRole("alert")).toHaveText(ar["offers.errors.notFound"]);
  await expect(page.getByText("Wrong content", { exact: true })).toHaveCount(0);
});

for (const transition of ["login('account-B')", "logout()", "logout();login('account-A')"]) {
  test(`T24 ${transition} rejects a late offer response even if cancellation is ineffective`, async ({ page }) => {
    await mount(page, "ignore-abort", [inquiry("private-A", "offer")]);
    await page.evaluate("deferOffers=true"); await open(page); await pinned(page).click();
    await expect.poll(() => page.evaluate("offerCalls.length")).toBe(1); await page.evaluate(transition);
    await expect(dialog(page)).toHaveCount(0); await page.evaluate("offerCalls[0].succeed()");
    expect(await page.evaluate("offerCalls[0].aborted")).toBe(true);
    await expect(page.getByTestId("professional-offer-full-text")).toHaveCount(0);
  });
}

test("T24 deep-link account switch refetches independently and cannot show the old session response", async ({ page }) => {
  await mount(page, "ignore-abort"); await page.evaluate("deferOffers=true;updateUi({path:'/posts-and-offers',search:'offer=shared-id',contentPage:true})");
  await expect.poll(() => page.evaluate("offerCalls.length")).toBe(1); await page.evaluate("login('account-B')");
  await expect.poll(() => page.evaluate("offerCalls.length")).toBe(2);
  await page.evaluate("offerCalls[0].succeed({...offers['shared-id'],id:'shared-id',content:'Account A result',startsAt:'2020-01-01T00:00:00Z',endsAt:'2099-01-01T00:00:00Z'})");
  await expect(page.getByText("Account A result", { exact: true })).toHaveCount(0);
  await page.evaluate("offerCalls[1].succeed()");
  await expect(page.getByTestId("professional-offer-full-text")).toHaveText("Exact offer shared-id");
  expect(await page.evaluate("offerCalls.map(c=>c.token)")).toEqual(["account-A-token", "account-B-token"]);
});

for (const lang of ["ar", "en"] as const) for (const width of [390, 768, 1366]) {
  test(`T25/T26/T27 ${lang} at ${width}px: compact card, exact details, focus and return`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mount(page, `lang=${lang}`, [inquiry("responsive-offer", "offer")]); await open(page);
    expect((await pinned(page).boundingBox())!.height).toBeLessThan(80);
    const link = page.getByRole("link", { name: (lang === "ar" ? ar : en)["messages.inquiry.viewItem"], exact: true });
    await link.focus(); await page.keyboard.press("Enter"); await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole("heading")).toHaveText((lang === "ar" ? ar : en)["offers.form.details"]);
    await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const rect = await dialog(page).boundingBox(); expect(rect!.x).toBeGreaterThanOrEqual(0); expect(rect!.x + rect!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape"); await expect(dialog(page)).toHaveCount(0); await expect(link).toBeFocused();
  });
}
