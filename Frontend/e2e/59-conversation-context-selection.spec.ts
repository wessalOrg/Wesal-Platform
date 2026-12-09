import { expect, test } from "@playwright/test";
import { contentInquiryTarget, findThreadContextCard, mapThreadMessageDto } from "../src/lib/conversation-mapper";
import { professionalOfferPath } from "../src/lib/offer-links";
import type { ThreadMessage } from "../src/types/messages";

const message = (id: string, kind: "post" | "offer", time: string, available = true): ThreadMessage => ({
  id: `message-${id}`, senderUserId: "customer", senderName: "Customer", content: `Inquiry ${id}`,
  sentAt: time, delivery: "sent", contextPostId: kind === "post" ? id : null,
  contextOfferId: kind === "offer" ? id : null, contextTitle: `Title ${id}`,
  contextText: `Text ${id}`, contextImageUrl: `/images/${id}.png`, contextOwnerUserId: `owner-${id}`,
  contextItemAvailable: available,
});

test("T02 Post A followed by Post B selects B without rewriting historical context", () => {
  const rows = [message("A", "post", "2026-11-27T10:00:00Z"), message("B", "post", "2026-11-27T11:00:00Z")];
  const original = structuredClone(rows);
  expect(findThreadContextCard(rows)?.contextPostId).toBe("B");
  expect(rows).toEqual(original);
});

test("T01 a single inquiry preserves its ID, owner, image and metadata", () => {
  const row = message("A", "post", "2026-11-27T10:00:00Z");
  expect(findThreadContextCard([row])).toMatchObject({ contextPostId: "A", contextOfferId: null,
    contextOwnerUserId: "owner-A", contextImageUrl: "/images/A.png", contextItemAvailable: true });
});

for (const [first, last] of [["post", "offer"], ["offer", "post"]] as const) {
  test(`T03/T04 ${first} followed by ${last} selects the latest type`, () => {
    const rows = [message("A", first, "2026-11-27T10:00:00Z"), message("B", last, "2026-11-27T11:00:00Z")];
    expect(contentInquiryTarget(findThreadContextCard(rows)!)).toEqual({ kind: last, id: "B" });
  });
}

test("T05 ordinary messages never replace the inquiry", () => {
  const plain: ThreadMessage = { id: "plain", content: "Hello", sentAt: "2026-11-27T12:00:00Z", senderUserId: "customer", senderName: "Customer", delivery: "sent" };
  expect(findThreadContextCard([message("A", "post", "2026-11-27T10:00:00Z"), plain])?.contextPostId).toBe("A");
});

test("T06/T07/T13 message order and refreshes do not regress the newest context", () => {
  const a = message("A", "post", "2026-11-27T10:00:00Z"), b = message("B", "offer", "2026-11-27T11:00:00Z");
  expect(findThreadContextCard([b, a])).toEqual(findThreadContextCard([a, b]));
  expect(findThreadContextCard([b, a])?.contextOfferId).toBe("B");
});

test("T10 explicit successful inquiry outranks old history without borrowing unrelated metadata", () => {
  const old = message("A", "post", "2026-11-27T10:00:00Z");
  expect(findThreadContextCard([old], { kind: "offer", id: "B" })).toEqual({ contextPostId: null, contextOfferId: "B",
    contextTitle: null, contextText: null, contextImageUrl: null, contextOwnerUserId: null, contextItemAvailable: null });
});

test("T10 explicit metadata comes only from matching content type and ID", () => {
  const rows = [message("A", "post", "2026-11-27T11:00:00Z"), message("B", "offer", "2026-11-27T10:00:00Z")];
  expect(findThreadContextCard(rows, { kind: "offer", id: "B" })).toMatchObject({ contextOfferId: "B", contextImageUrl: "/images/B.png", contextOwnerUserId: "owner-B" });
});

test("T11 unavailable latest inquiry stays selected instead of falling back", () => {
  const rows = [message("A", "post", "2026-11-27T10:00:00Z"), message("B", "offer", "2026-11-27T11:00:00Z", false)];
  expect(findThreadContextCard(rows)).toMatchObject({ contextOfferId: "B", contextItemAvailable: false });
});

test("T12 ID-only context remains usable without fabricating optional fields", () => {
  const row = mapThreadMessageDto({ id: "partial", contextPostId: "A", sentAt: "2026-11-27T10:00:00Z" });
  expect(row).not.toBeNull();
  expect(findThreadContextCard([row!])).toMatchObject({ contextPostId: "A", contextImageUrl: null, contextOwnerUserId: null, contextItemAvailable: null });
});

for (const invalidTime of ["", "not-a-date"]) {
  test(`T14 conflicting inquiries with missing or invalid timestamp (${invalidTime}) are ambiguous`, () => {
    const rows = [message("A", "post", "2026-11-27T10:00:00Z"), message("B", "offer", invalidTime)];
    expect(findThreadContextCard(rows)).toBeNull();
    expect(findThreadContextCard(rows, { kind: "offer", id: "B" })?.contextOfferId).toBe("B");
  });
}

test("T14 timestamp ties between different contexts do not guess message-ID ordering", () => {
  const time = "2026-11-27T10:00:00Z";
  expect(findThreadContextCard([message("A", "post", time), message("B", "offer", time)])).toBeNull();
});

test("T14 the API mapper must not fabricate inquiry timestamps or boolean availability", () => {
  const row = mapThreadMessageDto({ id: "partial", contextPostId: "B", contextItemAvailable: "false" });
  expect(row).toMatchObject({ sentAt: "", contextItemAvailable: null });
  expect(findThreadContextCard([message("A", "post", "2026-11-27T10:00:00Z"), row!])).toBeNull();
  expect(contentInquiryTarget({ contextPostId: "A", contextOfferId: "B" })).toBeNull();
});

test("T19 canonical deep link encodes the exact offer ID", () => {
  expect(professionalOfferPath("offer / B&x")).toBe("/posts-and-offers?offer=offer%20%2F%20B%26x");
});
