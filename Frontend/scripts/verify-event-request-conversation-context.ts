/**
 * Targeted verification for Event Request conversation context presentation
 * helpers (Task 6) and legacy message-derived recognizers.
 * Authoritative conversation-details mapping is covered by
 * verify-event-request-conversation-details.ts (INT-05).
 * Run: npx tsx scripts/verify-event-request-conversation-context.ts
 */
import assert from "node:assert/strict";
import { translate } from "../src/i18n/translate";
import {
  buildEventRequestConversationContext,
  eventRequestContextServiceLabelKey,
  findThreadEventRequestContext,
  parseEventRequestConversationContext,
} from "../src/lib/event-request-conversation-context";
import { mapThreadMessageDto } from "../src/lib/conversation-mapper";
import { resolveNotificationActionUrl } from "../src/lib/platform-notification-routes";
import type { ThreadMessage } from "../src/types/messages";

const hall = buildEventRequestConversationContext({
  eventRequestId: "00000000-0000-0000-0000-000000001001",
  seekerName: "أحمد محمد",
  eventDate: "2026-12-25",
  eventTypeLabel: "حفل تخرج",
  serviceType: "HALL",
});
assert.ok(hall);
assert.equal(hall.serviceType, "HALL");
assert.equal(
  translate(eventRequestContextServiceLabelKey("HALL"), "ar"),
  "قاعة مناسبات",
);
assert.equal(
  translate(eventRequestContextServiceLabelKey("DECORATION_GIFTS"), "ar"),
  "التزيين والهدايا",
);
assert.equal(
  translate(eventRequestContextServiceLabelKey("PHOTOGRAPHY"), "en"),
  "Event photography",
);

assert.equal(
  buildEventRequestConversationContext({
    seekerName: "أحمد",
    eventDate: "2026-12-25",
    eventTypeLabel: "WEDDING",
    serviceType: "HALL",
  }),
  null,
);
assert.equal(
  buildEventRequestConversationContext({
    seekerName: "أحمد",
    eventDate: "2026-02-30",
    eventTypeLabel: "زفاف",
    serviceType: "HALL",
  }),
  null,
);
assert.equal(
  buildEventRequestConversationContext({
    seekerName: "أحمد",
    eventDate: "2026-12-25",
    eventTypeLabel: "زفاف",
    serviceType: "UNKNOWN",
  }),
  null,
);

const nested = parseEventRequestConversationContext({
  eventRequestContext: {
    eventRequestId: "req-1",
    fullName: "سلمى",
    eventDate: "2026-12-01",
    eventType: "زفاف",
    serviceType: "PHOTOGRAPHY",
  },
});
assert.ok(nested);
assert.equal(nested.serviceType, "PHOTOGRAPHY");
assert.equal(nested.seekerName, "سلمى");

const flat = parseEventRequestConversationContext({
  eventRequestId: "req-2",
  fullName: "سارة أحمد",
  eventDate: "2026-12-10",
  eventType: "حفل مولود",
  serviceType: "DECORATION_GIFTS",
});
assert.ok(flat);
assert.equal(flat.eventTypeLabel, "حفل مولود");

const fromPayload = parseEventRequestConversationContext({
  payloadJson: JSON.stringify({
    eventRequestId: "req-3",
    fullName: "نور",
    eventDate: "2026-11-01",
    eventType: "ورشة عمل",
    serviceType: "HALL",
  }),
});
assert.ok(fromPayload);
assert.equal(fromPayload.seekerName, "نور");

assert.equal(parseEventRequestConversationContext({ fullName: "فقط اسم" }), null);
assert.equal(parseEventRequestConversationContext(null), null);
assert.equal(parseEventRequestConversationContext("not-json"), null);

const mapped = mapThreadMessageDto({
  id: "msg-1",
  senderUserId: "provider",
  senderName: "Owner",
  content: "",
  sentAt: "2026-12-10T10:00:00Z",
  eventRequestContext: {
    eventRequestId: "req-1",
    fullName: "أحمد محمد",
    eventDate: "2026-12-25",
    eventType: "حفل تخرج",
    serviceType: "HALL",
  },
});
assert.ok(mapped);
assert.ok(mapped.eventRequestContext);
assert.equal(mapped.eventRequestContext?.seekerName, "أحمد محمد");

const older: ThreadMessage = {
  id: "a",
  senderUserId: "u",
  senderName: "U",
  content: "hi",
  sentAt: "2026-12-01T10:00:00Z",
  delivery: "sent",
  eventRequestContext: buildEventRequestConversationContext({
    eventRequestId: "old",
    seekerName: "قديم",
    eventDate: "2026-12-01",
    eventTypeLabel: "زفاف",
    serviceType: "HALL",
  }),
};
const newer: ThreadMessage = {
  id: "b",
  senderUserId: "u",
  senderName: "U",
  content: "hi",
  sentAt: "2026-12-10T10:00:00Z",
  delivery: "sent",
  eventRequestContext: buildEventRequestConversationContext({
    eventRequestId: "new",
    seekerName: "جديد",
    eventDate: "2026-12-25",
    eventTypeLabel: "حفل تخرج",
    serviceType: "PHOTOGRAPHY",
  }),
};
assert.equal(findThreadEventRequestContext([older, newer])?.eventRequestId, "new");
assert.equal(findThreadEventRequestContext([]), null);

const ambiguousA: ThreadMessage = {
  ...older,
  id: "c",
  sentAt: "",
  eventRequestContext: buildEventRequestConversationContext({
    eventRequestId: "x1",
    seekerName: "أ",
    eventDate: "2026-12-01",
    eventTypeLabel: "زفاف",
    serviceType: "HALL",
  }),
};
const ambiguousB: ThreadMessage = {
  ...newer,
  id: "d",
  sentAt: "",
  eventRequestContext: buildEventRequestConversationContext({
    eventRequestId: "x2",
    seekerName: "ب",
    eventDate: "2026-12-02",
    eventTypeLabel: "زفاف",
    serviceType: "HALL",
  }),
};
assert.equal(findThreadEventRequestContext([ambiguousA, ambiguousB]), null);

assert.equal(
  resolveNotificationActionUrl("event_request_hall", {
    conversation_id: "00000000-0000-0000-0000-000000000999",
  }),
  "/owner/messages?conversation_id=00000000-0000-0000-0000-000000000999",
);
assert.equal(
  resolveNotificationActionUrl("event_request_photography", {
    conversation_id: "00000000-0000-0000-0000-000000000999",
  }),
  "/profile/messages?conversation_id=00000000-0000-0000-0000-000000000999",
);

assert.equal(translate("messages.eventRequest.title", "ar"), "طلب مناسبة");
assert.equal(
  translate("messages.eventRequest.subtitle", "ar"),
  "بدأت هذه المحادثة من طلب مناسبة",
);

console.log("verify-event-request-conversation-context: ok");
