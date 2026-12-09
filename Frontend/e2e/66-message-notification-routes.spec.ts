import { expect, test } from "@playwright/test";
import { conversationMessagesPath } from "../src/constants/seekerDashboardNav";
import { resolveNotificationActionUrl } from "../src/lib/platform-notification-routes";
import { mapServerNotification } from "../src/lib/platform-notification-mapper";

test("T01 Administrator notification uses its actual messaging route with exact ID", () => {
  const id = "conversation / +? العربية";
  const url = new URL(conversationMessagesPath("Admin", { conversationId: id }), "http://localhost");
  expect(url.pathname).toBe("/admin/messages");
  expect(url.searchParams.get("conversation_id")).toBe(id);
});

for (const [role, base] of [["Admin", "/admin/messages"], ["RegisteredUser", "/profile/messages"], ["HallOwner", "/owner/messages"], ["EventCoordinator", "/profile/messages"], ["Photographer", "/profile/messages"], [" admin ", "/admin/messages"], ["owner", "/owner/messages"], ["Unknown", "/profile/messages"], [null, "/profile/messages"]] as const) {
  test(`T06–T09/T23 ${role}: role destination and supported query values`, () => {
    const url = new URL(conversationMessagesPath(role, { conversationId: "exact+id", hallId: "hall / 1", attach: true }), "http://localhost");
    expect(url.pathname).toBe(base); expect(url.searchParams.get("conversation_id")).toBe("exact+id");
    expect(url.searchParams.get("hallId")).toBe("hall / 1"); expect(url.searchParams.get("attach")).toBe("1");
  });
}

for (const old of ["/messages/exact%2Bid?attach=1", "/profile/messages?conversation_id=exact%2Bid&hallId=H&attach=1&peer=Peer", "/owner/messages?conversation_id=exact%2Bid", "/admin/messages?conversation_id=exact%2Bid"]) {
  test(`T02/T23 Admin repairs supported legacy message destination ${old}`, () => {
    const url = new URL(resolveNotificationActionUrl("new_message", {}, old, "admin", "Admin"), "http://localhost");
    expect(url.pathname).toBe("/admin/messages"); expect(url.searchParams.get("conversation_id")).toBe("exact+id");
    if (old.includes("attach")) expect(url.searchParams.get("attach")).toBe("1");
    if (old.includes("peer")) expect(url.searchParams.get("peer")).toBe("Peer");
  });
}

for (const role of ["RegisteredUser", "HallOwner", "EventCoordinator", "Photographer"]) {
  test(`T23 ${role}: legacy public direct link remains supported`, () => {
    expect(resolveNotificationActionUrl("new_message", { conversation_id: "C" }, "/messages/C?attach=1", "seeker", role)).toBe("/messages/C?attach=1");
  });
  test(`${role}: trusted metadata wins over an obsolete URL without routing to another role`, () => {
    const url = new URL(resolveNotificationActionUrl("new_message", { conversation_id: "correct" }, "/admin/messages?conversation_id=wrong", "seeker", role), "http://localhost");
    expect(url.pathname).toBe(role === "HallOwner" ? "/owner/messages" : "/profile/messages");
    expect(url.searchParams.get("conversation_id")).toBe("correct");
  });
}

for (const role of ["EventCoordinator", "Photographer"]) {
  test(`T10/T11 ${role}: administration-contact flag survives notification routing`, () => {
    const mapped = mapServerNotification({ kind: role === "Photographer" ? "AdminMessageForPhotographer" : "AdminMessageForCoordinator", title: "Administration", conversationId: "C" }, role)!;
    const url = new URL(resolveNotificationActionUrl(mapped.type, mapped.metadata, mapped.action_url, mapped.audience, role), "http://localhost");
    expect(url.pathname).toBe("/profile/messages"); expect(url.searchParams.get("contact")).toBe("admin"); expect(url.searchParams.get("conversation_id")).toBe("C");
  });
}

for (const id of ["", "  ", "\u0000invalid"]) {
  test(`T12 invalid identifier ${JSON.stringify(id)} never becomes another conversation`, () => {
    expect(resolveNotificationActionUrl("new_message", { conversation_id: id }, undefined, "admin", "Admin")).toBe("/admin/messages");
  });
}

test("T12 malformed or external message links cannot supply a fabricated conversation", () => {
  expect(resolveNotificationActionUrl("new_message", {}, "/messages/%ZZ", "admin", "Admin")).toBe("/admin/messages");
  expect(resolveNotificationActionUrl("new_message", {}, "https://external.invalid/messages/wrong", "admin", "Admin")).toBe("/admin/messages");
});

for (const [role, audience] of [["Admin", "admin"], ["HallOwner", "owner"], ["RegisteredUser", "seeker"], ["EventCoordinator", "seeker"], ["Photographer", "seeker"]] as const) {
  test(`${role}: generic message presentation uses recipient identity, not sender display name`, () => {
    expect(mapServerNotification({ kind: "NewMessage", title: "Admin", conversationId: "C" }, role)?.audience).toBe(audience);
    expect(mapServerNotification({ kind: "BookingRequestSentToRequester", title: "Booking", targetId: "B" }, role)?.audience).toBe("seeker");
  });
}

test("T02 Admin persistent notification cannot retain a seeker destination", () => {
  expect(resolveNotificationActionUrl("new_message", { conversation_id: "exact" }, "/profile/messages?conversation_id=exact", "admin"))
    .toBe("/admin/messages?conversation_id=exact");
});
