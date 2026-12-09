import { expect, test } from "@playwright/test";
import { isAdminAccountConversation } from "../src/lib/admin-account-conversation";
import { isOwnerAdminConversation, pickOwnerAdminConversation } from "../src/lib/owner-admin-conversation";
import { mapInboxItemDto } from "../src/lib/conversation-mapper";
import { canPerformAccountAction } from "../src/lib/account-permissions";
import type { ConversationSummary } from "../src/types/messages";

const conversation = (name: string, kind: ConversationSummary["kind"] = "CustomerProvider", participantId = "ordinary-customer"): ConversationSummary => ({
  conversationId: "customer-thread", kind, hallId: "", hallName: "", otherParticipantId: participantId,
  otherParticipantName: name, lastMessagePreview: "Hello", lastMessageAt: null, createdAt: "2026-11-27T10:00:00Z",
  messageCount: 1, unreadMessageCount: 3, isUnread: true,
});

for (const name of ["Customer", "Admin", "Administrator", "Administration", "Wesal", "Wesal Admin", "إدارة وصال", "فريق وصال", "  wEsAl TeAm  ", "  ADMIN  ", "فريق وصال - الإدارة"]) {
  test(`T01/T03/T04/T05 CustomerProvider keeps customer classification for ${name}`, () => {
    const row = conversation(name);
    expect(isAdminAccountConversation(row)).toBe(false);
    expect(isOwnerAdminConversation(row)).toBe(false);
  });
}

for (const name of ["Mohammad Ahmad", "Wesal Team", "Admin", "إدارة وصال"]) {
  test(`T06/T07 AdminAccount remains administration for ${name}`, () => {
    const row = conversation(name, "AdminAccount");
    expect(isAdminAccountConversation(row)).toBe(true);
    expect(isOwnerAdminConversation(row)).toBe(true);
  });
}

test("T08 CustomerProvider overrides even reserved legacy participant identifiers", () => {
  for (const id of ["admin", "system"]) {
    expect(isAdminAccountConversation(conversation("Wesal Team", "CustomerProvider", id))).toBe(false);
    expect(isOwnerAdminConversation(conversation("Admin", "CustomerProvider", id))).toBe(false);
  }
});

test("T08 hall-scoped administration remains separate from the professional AdminAccount tab", () => {
  const admin = { ...conversation("Personal name", "HallBooking", "admin"), hallId: "hall-1" };
  expect(isOwnerAdminConversation(admin)).toBe(true);
  expect(isAdminAccountConversation(admin)).toBe(false);
  expect(isOwnerAdminConversation({ ...admin, otherParticipantId: "customer" })).toBe(false);
});

for (const kind of [null, undefined, "HallBooking", "UnknownFutureKind"]) {
  test(`T09/T11 existing reserved identities support legacy ${kind} without depending on a name`, () => {
    for (const id of ["admin", "  SYSTEM  "]) {
      const row = { ...conversation("Ordinary personal name", kind, id), kind };
      expect(isAdminAccountConversation(row)).toBe(true);
      expect(isOwnerAdminConversation(row)).toBe(true);
    }
  });
}

for (const kind of [null, undefined, "UnknownFutureKind", "HallBooking"]) {
  test(`T10/T11 ambiguous ${kind} never infers administration from the display name`, () => {
    const row = { ...conversation("Wesal Team - Admin", kind), kind };
    expect(isAdminAccountConversation(row)).toBe(false);
    expect(isOwnerAdminConversation(row)).toBe(false);
  });
}

test("T10 a sole hall customer must never be chosen as the hall administration contact", () => {
  const customer = { ...conversation("Admin", "CustomerProvider"), hallId: "hall-1" };
  expect(pickOwnerAdminConversation([customer], "hall-1")).toBeNull();
  expect(pickOwnerAdminConversation([{ ...customer, kind: null }], "hall-1")).toBeNull();
  const admin = { ...conversation("Personal name", "HallBooking", "system"), conversationId: "actual-admin", hallId: "hall-1" };
  expect(pickOwnerAdminConversation([customer, admin], "hall-1")?.conversationId).toBe("actual-admin");
});

test("T08 numeric, case and whitespace kind normalization matches the API mapper", () => {
  for (const raw of [2, "2", " cUsToMeRpRoViDeR "]) {
    const row = mapInboxItemDto({ ...conversation("Wesal Team"), kind: raw });
    expect(row?.kind).toBe("CustomerProvider"); expect(isAdminAccountConversation(row)).toBe(false);
  }
  for (const raw of [1, "1", " aDmInAcCoUnT "]) {
    const row = mapInboxItemDto({ ...conversation("Personal name"), kind: raw });
    expect(row?.kind).toBe("AdminAccount"); expect(isAdminAccountConversation(row)).toBe(true);
  }
});

test("T10 null and absent rows are not administration", () => {
  expect(isAdminAccountConversation(null)).toBe(false); expect(isAdminAccountConversation(undefined)).toBe(false);
});

for (const role of ["EventCoordinator", "Photographer"] as const) for (const approvalStatus of ["Approved", "Pending", "Rejected", "NeedsChanges"]) {
  test(`T17/T18 ${role} ${approvalStatus}: MessageAdmin permission remains independent of publishing`, () => {
    const ctx = { authenticated: true, role, isSetupComplete: true, approvalStatus, statusLoading: false };
    expect(canPerformAccountAction("MessageAdmin", ctx)).toBe(true);
    expect(canPerformAccountAction("CreateOffer", ctx)).toBe(approvalStatus === "Approved");
  });
}

test("T02 CustomerProvider named Wesal Team remains customer on every surface", () => {
  const row = conversation("Wesal Team");
  expect(isAdminAccountConversation(row)).toBe(false);
  expect(isOwnerAdminConversation(row)).toBe(false);
});
