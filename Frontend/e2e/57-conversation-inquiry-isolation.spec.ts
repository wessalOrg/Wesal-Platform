import { expect, test } from "@playwright/test";
import { buildInquiryHarness, mountInquiryHarness, settleInquiry, startInquiry } from "./helpers/conversation-inquiry-harness";

test.beforeAll(buildInquiryHarness);

test("T01 valid post inquiry opens its conversation and preserves history and draft", async ({ page }) => {
  await mountInquiryHarness(page); await startInquiry(page); await settleInquiry(page, 0);
  await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("old-thread");
  await expect(page.getByTestId("message-thread-body")).toContainText("Existing history old-thread");
  await expect(page.locator("textarea")).toHaveValue("Draft post-one");
});

test("T04 logout during an inquiry cannot open the old conversation", async ({ page }) => {
  await mountInquiryHarness(page, "ignore-abort"); await startInquiry(page); await page.evaluate("logout()");
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  expect(await page.evaluate("({opened,navigations,open:inbox.isOpen,selected:inbox.selectedId})")).toEqual({ opened: [], navigations: [], open: false, selected: null });
});

for (const kind of ["offer", "profile"]) {
  test(`T02/T03 valid ${kind} inquiry preserves its API and opens the correct thread`, async ({ page }) => {
    await mountInquiryHarness(page); await startInquiry(page, kind, "provider-or-content");
    expect(await page.evaluate("calls[0].path")).toBe(kind === "offer" ? "/offers/provider-or-content/conversation" : "/professionals/provider-or-content/conversations");
    await settleInquiry(page, 0, "new-thread");
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("new-thread");
    await expect(page.getByTestId("message-thread-body")).toContainText("Existing history new-thread");
    expect(await page.evaluate("opened")).toEqual(["one:provider-or-content"]);
  });
}

for (const kind of ["post", "offer", "profile"]) {
  for (const transition of ["login('account-B')", "logout();login('account-A')", "login('account-A','RegisteredUser','new-token')"]) {
    test(`T05/T06/T07 ${kind}: ${transition} invalidates its initiating session even when cancellation is ineffective`, async ({ page }) => {
      await mountInquiryHarness(page, "ignore-abort"); await startInquiry(page, kind); await page.evaluate(transition);
      await expect(page.getByTestId("initiator-one")).toHaveAttribute("data-starting", "false");
      await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(1);
      expect(await page.evaluate("({opened,navigations,open:inbox.isOpen,selected:inbox.selectedId})")).toEqual({ opened: [], navigations: [], open: false, selected: null });
      expect(await page.evaluate("calls[0].aborted")).toBe(true);
      await expect(page.getByTestId("initiator-one").locator("output")).toBeEmpty();
    });
  }
}

for (const status of [401, 500]) {
  test(`T08 obsolete HTTP ${status} cannot show an error or redirect the new session`, async ({ page }) => {
    await mountInquiryHarness(page, "ignore-abort"); await startInquiry(page); await page.evaluate("login('account-B')");
    await settleInquiry(page, 0, "", status); await expect.poll(() => page.evaluate("results.length")).toBe(1);
    expect(await page.evaluate("navigations")).toEqual([]);
    await expect(page.getByTestId("initiator-one").locator("output")).toBeEmpty();
  });
}

for (const first of ["post", "offer", "profile"]) {
  test(`T09/T10 newer inquiry supersedes an older ${first} across different components`, async ({ page }) => {
    await mountInquiryHarness(page, "ignore-abort"); await startInquiry(page, first);
    await startInquiry(page, "offer", "latest-offer", "two");
    await expect(page.getByTestId("initiator-one")).toHaveAttribute("data-starting", "false");
    await expect(page.getByTestId("initiator-two")).toHaveAttribute("data-starting", "true");
    await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(1);
    await expect(page.getByTestId("initiator-two")).toHaveAttribute("data-starting", "true");
    expect(await page.evaluate("inbox.isOpen")).toBe(false);
    await settleInquiry(page, 1, "new-thread"); await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("new-thread");
    expect(await page.evaluate("opened")).toEqual(["two:latest-offer"]);
  });
}

test("T09 an old result arriving after newer navigation cannot replace its selected thread", async ({ page }) => {
  await mountInquiryHarness(page, "ignore-abort"); await startInquiry(page); await startInquiry(page, "profile", "latest-provider", "two");
  await settleInquiry(page, 1, "new-thread"); await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("new-thread");
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(2);
  expect(await page.evaluate("inbox.selectedId")).toBe("new-thread");
  expect(await page.evaluate("opened")).toEqual(["two:latest-provider"]);
});

test("T10 an old failure cannot clear the newer loading state or inject an error", async ({ page }) => {
  await mountInquiryHarness(page, "ignore-abort"); await startInquiry(page); await startInquiry(page, "post", "new-post");
  await settleInquiry(page, 0, "", 500); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  await expect(page.getByTestId("initiator-one")).toHaveAttribute("data-starting", "true");
  await expect(page.getByTestId("initiator-one").locator("output")).toBeEmpty();
  await settleInquiry(page, 1, "new-thread"); await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("new-thread");
});

test("T11 cancellation on logout clears pending state without a misleading error", async ({ page }) => {
  await mountInquiryHarness(page); await startInquiry(page); await page.evaluate("logout()");
  await expect.poll(() => page.evaluate("calls[0].aborted")).toBe(true);
  await expect.poll(() => page.evaluate("results.length")).toBe(1);
  await expect(page.getByTestId("initiator-one")).toHaveAttribute("data-starting", "false");
  await expect(page.getByTestId("initiator-one").locator("output")).toBeEmpty();
  expect(await page.evaluate("({opened,navigations})")).toEqual({ opened: [], navigations: [] });
});

test("T12 missing AbortSignal support still rejects obsolete responses", async ({ page }) => {
  await mountInquiryHarness(page, "no-cancel"); await startInquiry(page); await page.evaluate("login('account-B')");
  expect(await page.evaluate("calls[0].signal===undefined")).toBe(true);
  // This transport has no cancellation support; ownership must reject its result independently.
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  expect(await page.evaluate("inbox.selectedId")).toBe(null);
  expect(await page.evaluate("opened.length+navigations.length")).toBe(0);
});

test("T13 unmount cancels ownership; a remount cannot receive its stale result", async ({ page }) => {
  await mountInquiryHarness(page, "ignore-abort"); await startInquiry(page);
  await page.evaluate("updateUi({initiators:false})"); await expect(page.getByTestId("initiator-one")).toHaveCount(0);
  expect(await page.evaluate("calls[0].aborted")).toBe(true);
  await page.evaluate("updateUi({initiators:true})"); await startInquiry(page, "post", "new-post");
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  await expect(page.getByTestId("initiator-one")).toHaveAttribute("data-starting", "true");
  await settleInquiry(page, 1, "new-thread"); await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("new-thread");
});

for (const query of ["ignore-abort", "ignore-abort&page"]) {
  test(`T14/T15/T16 old inquiries cannot reactivate viewing after a new session opens a thread (${query})`, async ({ page }) => {
    await mountInquiryHarness(page, query); await startInquiry(page); await page.evaluate("login('account-B')");
    await startInquiry(page, "profile", "new-provider", "two"); await settleInquiry(page, 1, "new-thread");
    await expect.poll(() => page.evaluate("view().conversationId")).toBe("new-thread");
    await expect.poll(() => page.evaluate("reads.some(r=>r.id==='new-thread')")).toBe(true);
    const before = await page.evaluate("({reads:[...reads],hubReads:[...hubReads],presence:[...presence]})");
    await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(2);
    expect(await page.evaluate("({reads,hubReads,presence})")).toEqual(before);
    expect(await page.evaluate("({id:view().conversationId,user:view().account.userId})")).toEqual({ id: "new-thread", user: "account-B" });
    expect(await page.evaluate("inbox.selectedId")).toBe("new-thread");
  });
}

test("T17 StrictMode and repeated clicks dispatch one request and one opening callback", async ({ page }) => {
  await mountInquiryHarness(page);
  await page.evaluate("void starts.one('post','same');void starts.one('post','same');void starts.one('post','same')");
  await expect.poll(() => page.evaluate("calls.length")).toBe(1);
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(3);
  expect(await page.evaluate("opened")).toEqual(["one:same"]);
});

for (const lang of ["ar", "en"]) {
  test(`T18 ${lang}: a current failure is localized and recovery keeps the normal flow`, async ({ page }) => {
    await mountInquiryHarness(page, `lang=${lang}`); await startInquiry(page); await settleInquiry(page, 0, "", 500);
    const error = page.getByTestId("initiator-one").locator("output");
    await expect(error).not.toBeEmpty(); await expect(error).not.toContainText("Technical backend detail");
    await expect(page.getByTestId("initiator-one")).toHaveAttribute("data-starting", "false");
    await startInquiry(page); await expect(error).toBeEmpty(); await settleInquiry(page, 1);
    await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("old-thread");
  });
}

test("an onOpened callback that switches accounts cannot subsequently open a stale panel", async ({ page }) => {
  await mountInquiryHarness(page); await startInquiry(page); await page.evaluate("window.onOpenedAction=()=>login('account-B')");
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  expect(await page.evaluate("inbox.isOpen")).toBe(false); expect(await page.evaluate("inbox.selectedId")).toBe(null);
});

test("without a provider valid navigation uses the existing role-specific messages route", async ({ page }) => {
  await mountInquiryHarness(page, "no-provider"); await page.evaluate("login('owner-account','HallOwner')");
  await startInquiry(page, "profile", "provider"); await settleInquiry(page, 0, "new-thread");
  await expect.poll(() => page.evaluate("navigations")).toEqual(["/owner/messages?conversation_id=new-thread"]);
});

test("an obsolete fallback inquiry cannot navigate after logout", async ({ page }) => {
  await mountInquiryHarness(page, "no-provider&ignore-abort"); await startInquiry(page, "profile", "provider");
  await page.evaluate("logout()"); await settleInquiry(page, 0); await expect.poll(() => page.evaluate("results.length")).toBe(1);
  expect(await page.evaluate("navigations")).toEqual([]);
});

test("guests keep the existing login destination without sending an authenticated inquiry", async ({ page }) => {
  await mountInquiryHarness(page); await page.evaluate("logout()"); await page.getByRole("button", { name: "Post one", exact: true }).click();
  await expect.poll(() => page.evaluate("navigations")).toEqual(["/login?redirect=%2Fposts%2Fpost-one"]);
  expect(await page.evaluate("calls")).toEqual([]);
});

test("a current 401 keeps the normal login redirect and never opens a thread", async ({ page }) => {
  await mountInquiryHarness(page); await startInquiry(page, "offer", "offer-one"); await settleInquiry(page, 0, "", 401);
  await expect.poll(() => page.evaluate("navigations")).toEqual(["/login?redirect=%2Fdiscover%3Ffilter%3DOffers%26offer%3Doffer-one"]);
  expect(await page.evaluate("opened")).toEqual([]);
});

test("a retained start callback cannot dispatch with the next account credentials in the same turn", async ({ page }) => {
  await mountInquiryHarness(page);
  await page.evaluate("const oldStart=starts.one;login('account-B');void oldStart('post','obsolete')");
  await expect.poll(() => page.evaluate("results.length")).toBe(1);
  expect(await page.evaluate("calls")).toEqual([]); expect(await page.evaluate("opened")).toEqual([]);
});

test("an onOpened callback starting another inquiry retains the newer intent", async ({ page }) => {
  await mountInquiryHarness(page); await startInquiry(page);
  await page.evaluate("window.onOpenedAction=()=>{window.onOpenedAction=null;void starts.two('offer','latest-offer')}");
  await settleInquiry(page, 0); await expect.poll(() => page.evaluate("calls.length")).toBe(2);
  expect(await page.evaluate("inbox.isOpen")).toBe(false);
  await expect(page.getByTestId("initiator-two")).toHaveAttribute("data-starting", "true");
  await settleInquiry(page, 1, "new-thread"); await expect.poll(() => page.evaluate("inbox.selectedId")).toBe("new-thread");
});
