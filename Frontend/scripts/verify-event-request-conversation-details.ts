/**
 * INT-05: conversation-details contract → Event Request context mapping.
 * Run: npx tsx scripts/verify-event-request-conversation-details.ts
 */
import assert from "node:assert/strict";
import {
  buildEventRequestConversationContext,
  findThreadEventRequestContext,
  mapEventRequestContextFromConversationDetails,
} from "../src/lib/event-request-conversation-context";
import { resolveEventRequestNotificationEventTypeLabel } from "../src/lib/event-request-notification";
import { mapConversationDetailsResponse } from "../src/services/conversations";
import type { ThreadMessage } from "../src/types/messages";

const CONVERSATION_ID = "00000000-0000-0000-0000-00000000c001";
const REQUEST_A = "00000000-0000-0000-0000-00000000a001";
const REQUEST_B = "00000000-0000-0000-0000-00000000b001";

const EVENT_TYPES = [
  "GRADUATION",
  "WEDDING",
  "NEWBORN",
  "WORKSHOP",
  "IMPORTANT_EVENT",
  "YOUTH_PARTY",
] as const;

const SERVICE_TYPES = ["HALL", "DECORATION_GIFTS", "PHOTOGRAPHY"] as const;

/** Exact backend ConversationResponse Event Request field names (camelCase JSON). */
const sampleResponse = {
  conversationId: CONVERSATION_ID,
  hallId: null,
  hallName: "",
  initiatorUserId: "seeker-ahmed",
  ownerUserId: "provider-hall",
  createdAt: "2026-12-01T10:00:00Z",
  isExisting: true,
  kind: "CustomerProvider",
  contextPostId: null,
  contextOfferId: null,
  eventRequestId: REQUEST_A,
  eventRequestSeekerName: "أحمد محمد",
  eventRequestDate: "2026-12-25",
  eventRequestType: "GRADUATION",
  eventRequestTypeLabel: "حفل تخرج",
  eventRequestService: "HALL",
};

const details = mapConversationDetailsResponse(sampleResponse);
assert.equal(details.conversationId, CONVERSATION_ID);
assert.equal(details.eventRequestId, REQUEST_A);
assert.equal(details.eventRequestSeekerName, "أحمد محمد");
assert.equal(details.eventRequestDate, "2026-12-25");
assert.equal(details.eventRequestType, "GRADUATION");
assert.equal(details.eventRequestTypeLabel, "حفل تخرج");
assert.equal(details.eventRequestService, "HALL");
assert.equal(details.kind, "CustomerProvider");

const pascal = mapConversationDetailsResponse({
  ConversationId: CONVERSATION_ID,
  EventRequestId: REQUEST_A,
  EventRequestSeekerName: "أحمد",
  EventRequestDate: "2026-12-25",
  EventRequestType: "WEDDING",
  EventRequestTypeLabel: "زفاف",
  EventRequestService: "PHOTOGRAPHY",
  IsExisting: true,
});
assert.equal(pascal.eventRequestService, "PHOTOGRAPHY");
assert.equal(pascal.eventRequestType, "WEDDING");

const ar = mapEventRequestContextFromConversationDetails(details, CONVERSATION_ID, "ar");
assert.ok(ar);
assert.equal(ar.eventRequestId, REQUEST_A);
assert.equal(ar.seekerName, "أحمد محمد");
assert.equal(ar.eventDate, "2026-12-25");
assert.equal(ar.serviceType, "HALL");
assert.equal(ar.eventTypeLabel, resolveEventRequestNotificationEventTypeLabel("GRADUATION", "ar"));

const en = mapEventRequestContextFromConversationDetails(details, CONVERSATION_ID, "en");
assert.ok(en);
assert.equal(en.eventTypeLabel, resolveEventRequestNotificationEventTypeLabel("GRADUATION", "en"));
assert.notEqual(en.eventTypeLabel, "GRADUATION");

for (const eventType of EVENT_TYPES) {
  const mapped = mapEventRequestContextFromConversationDetails(
    {
      ...details,
      eventRequestType: eventType,
      eventRequestTypeLabel: null,
    },
    CONVERSATION_ID,
    "en",
  );
  assert.ok(mapped, eventType);
  assert.equal(
    mapped.eventTypeLabel,
    resolveEventRequestNotificationEventTypeLabel(eventType, "en"),
  );
}

for (const service of SERVICE_TYPES) {
  const mapped = mapEventRequestContextFromConversationDetails(
    { ...details, eventRequestService: service },
    CONVERSATION_ID,
    "ar",
  );
  assert.ok(mapped, service);
  assert.equal(mapped.serviceType, service);
}

assert.equal(
  mapEventRequestContextFromConversationDetails(details, "other-id", "ar"),
  null,
);

const empty = mapConversationDetailsResponse({
  conversationId: CONVERSATION_ID,
  isExisting: true,
  eventRequestId: null,
  eventRequestSeekerName: null,
  eventRequestDate: null,
  eventRequestType: null,
  eventRequestTypeLabel: null,
  eventRequestService: null,
});
assert.equal(empty.eventRequestId, null);
assert.equal(
  mapEventRequestContextFromConversationDetails(empty, CONVERSATION_ID, "ar"),
  null,
);

assert.equal(
  mapEventRequestContextFromConversationDetails(
    {
      ...details,
      eventRequestSeekerName: null,
    },
    CONVERSATION_ID,
    "ar",
  ),
  null,
);
assert.equal(
  mapEventRequestContextFromConversationDetails(
    {
      ...details,
      eventRequestDate: "2026-02-30",
    },
    CONVERSATION_ID,
    "ar",
  ),
  null,
);
assert.equal(
  mapEventRequestContextFromConversationDetails(
    {
      ...details,
      eventRequestType: "UNKNOWN_EVENT",
      eventRequestTypeLabel: null,
    },
    CONVERSATION_ID,
    "ar",
  ),
  null,
);
assert.equal(
  mapEventRequestContextFromConversationDetails(
    {
      ...details,
      eventRequestService: "CATERING",
    },
    CONVERSATION_ID,
    "ar",
  ),
  null,
);

const isoDate = mapConversationDetailsResponse({
  ...sampleResponse,
  eventRequestDate: "2026-12-25T00:00:00Z",
});
assert.equal(isoDate.eventRequestDate, "2026-12-25");

const requestB = mapEventRequestContextFromConversationDetails(
  {
    ...details,
    eventRequestId: REQUEST_B,
    eventRequestSeekerName: "سارة",
    eventRequestDate: "2027-01-10",
    eventRequestType: "WEDDING",
    eventRequestTypeLabel: "زفاف",
    eventRequestService: "PHOTOGRAPHY",
  },
  CONVERSATION_ID,
  "ar",
);
assert.ok(requestB);
assert.equal(requestB.eventRequestId, REQUEST_B);
assert.equal(requestB.seekerName, "سارة");
assert.equal(requestB.serviceType, "PHOTOGRAPHY");
assert.notEqual(requestB.eventRequestId, REQUEST_A);

const staleMessage: ThreadMessage = {
  id: "m1",
  senderUserId: "u",
  senderName: "U",
  content: "",
  sentAt: "2026-11-01T10:00:00Z",
  delivery: "sent",
  eventRequestContext: buildEventRequestConversationContext({
    eventRequestId: REQUEST_A,
    seekerName: "قديم من رسالة",
    eventDate: "2026-11-01",
    eventTypeLabel: "زفاف",
    serviceType: "HALL",
  }),
};
assert.equal(findThreadEventRequestContext([staleMessage])?.seekerName, "قديم من رسالة");
assert.equal(
  mapEventRequestContextFromConversationDetails(empty, CONVERSATION_ID, "ar"),
  null,
  "authoritative null must not resurrect message-derived context",
);

const xss = mapEventRequestContextFromConversationDetails(
  {
    ...details,
    eventRequestSeekerName: '<script>alert(1)</script>',
  },
  CONVERSATION_ID,
  "ar",
);
assert.ok(xss);
assert.equal(xss.seekerName, '<script>alert(1)</script>');

const longName = "أ".repeat(200);
const long = mapEventRequestContextFromConversationDetails(
  { ...details, eventRequestSeekerName: longName },
  CONVERSATION_ID,
  "ar",
);
assert.ok(long);
assert.equal(long.seekerName.length, 200);

console.log("verify-event-request-conversation-details: ok");
console.log(
  JSON.stringify({
    endpoint: "GET /api/v1/conversations/{conversationId}",
    eventTypes: EVENT_TYPES.length,
    serviceTypes: SERVICE_TYPES.length,
  }),
);
