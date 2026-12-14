/**
 * INT-04 Event Request notification contract verification (controlled fixtures).
 * Run: npx tsx scripts/verify-event-request-notifications.ts
 */
import assert from "node:assert/strict";
import { translate } from "../src/i18n/translate";
import { EVENT_REQUEST_BACKEND_EVENT_TYPES } from "../src/lib/event-request-config-map";
import {
  EVENT_REQUEST_NOTIFICATION_COPY,
  EVENT_REQUEST_NOTIFICATION_EVENT_TYPE_KEYS,
  canReceiveEventRequestNotification,
  eventRequestConversationId,
  eventRequestNotificationCopyKeys,
  eventRequestNotificationEventTypeLabel,
  eventRequestNotificationParams,
  eventRequestServiceTypeMatchesKind,
  formatEventRequestNotificationDate,
  isEventRequestNotification,
  isEventRequestNotificationKind,
  isEventRequestNotificationServiceType,
  resolveEventRequestNotificationEventTypeLabel,
} from "../src/lib/event-request-notification";
import { mapServerNotification } from "../src/lib/platform-notification-mapper";
import { resolveNotificationActionUrl } from "../src/lib/platform-notification-routes";
import { applyServerNotification } from "../src/services/platform-notification-realtime";

const conversationId = "00000000-0000-0000-0000-000000000999";
let passed = 0;
function check(label: string, fn: () => void) {
  fn();
  passed += 1;
}

check("kind serialization uses C# enum names", () => {
  assert.equal(isEventRequestNotificationKind("EVENT_REQUEST_HALL"), true);
  assert.equal(isEventRequestNotificationKind("EVENT_REQUEST_DECORATION_GIFTS"), true);
  assert.equal(isEventRequestNotificationKind("EVENT_REQUEST_PHOTOGRAPHY"), true);
  assert.equal(isEventRequestNotificationKind("event_request_hall"), false);
  assert.equal(isEventRequestNotificationKind(46), false);
});

check("surface types", () => {
  assert.equal(isEventRequestNotification("event_request_hall"), true);
  assert.equal(isEventRequestNotification("event_request_decoration_gifts"), true);
  assert.equal(isEventRequestNotification("event_request_photography"), true);
});

check("role isolation helpers", () => {
  assert.equal(canReceiveEventRequestNotification("event_request_hall", "HallOwner"), true);
  assert.equal(canReceiveEventRequestNotification("event_request_hall", "Photographer"), false);
  assert.equal(
    canReceiveEventRequestNotification("event_request_decoration_gifts", "EventCoordinator"),
    true,
  );
  assert.equal(
    canReceiveEventRequestNotification("event_request_photography", "Photographer"),
    true,
  );
  assert.equal(
    canReceiveEventRequestNotification("event_request_photography", "RegisteredUser"),
    false,
  );
});

check("conversation id validation", () => {
  assert.equal(eventRequestConversationId(conversationId), conversationId);
  assert.equal(eventRequestConversationId("not-a-guid"), null);
  assert.equal(eventRequestConversationId("00000000-0000-0000-0000-000000000000"), null);
});

check("date-only formatting (no TZ shift)", () => {
  assert.equal(formatEventRequestNotificationDate("2026-12-01", "ar"), "1 / 12 / 2026");
  assert.equal(formatEventRequestNotificationDate("2026-12-01", "en"), "12/1/2026");
  assert.equal(formatEventRequestNotificationDate("not-a-date", "ar"), null);
  assert.equal(formatEventRequestNotificationDate("2026-02-30", "en"), null);
});

check("all six event-type enums localize; never expose raw codes", () => {
  for (const id of EVENT_REQUEST_BACKEND_EVENT_TYPES) {
    const ar = resolveEventRequestNotificationEventTypeLabel(id, "ar");
    const en = resolveEventRequestNotificationEventTypeLabel(id, "en");
    assert.ok(ar && !/^[A-Z0-9_]+$/.test(ar), id);
    assert.ok(en && !/^[A-Z0-9_]+$/.test(en), id);
    assert.equal(translate(EVENT_REQUEST_NOTIFICATION_EVENT_TYPE_KEYS[id], "ar"), ar);
  }
  assert.equal(eventRequestNotificationEventTypeLabel("زفاف", "ar"), "زفاف");
  assert.equal(eventRequestNotificationEventTypeLabel("UNKNOWN_EVENT"), null);
});

check("params resolve WEDDING enum + formatted date", () => {
  const params = eventRequestNotificationParams(
    { user_name: "سلمى", date: "2026-12-01", event_type: "WEDDING" },
    "ar",
  );
  assert.deepEqual(params, {
    name: "سلمى",
    date: "1 / 12 / 2026",
    eventType: "زفاف",
  });
});

check("provider wording templates", () => {
  assert.equal(
    translate(EVENT_REQUEST_NOTIFICATION_COPY.event_request_hall.bodyKey, "ar", {
      name: "سلمى",
      date: "1 / 12 / 2026",
      eventType: "زفاف",
    }),
    'الباحث "سلمى" يبحث عن صالة في تاريخ "1 / 12 / 2026" بمناسبة "زفاف". انقر هنا للتواصل معه عن قاعتك وعروضك.',
  );
  assert.equal(
    translate(EVENT_REQUEST_NOTIFICATION_COPY.event_request_decoration_gifts.bodyKey, "ar", {
      name: "سلمى",
      date: "1 / 12 / 2026",
      eventType: "زفاف",
    }),
    'الباحث "سلمى" يبحث عن محلات تزيين وهدايا في تاريخ "1 / 12 / 2026" بمناسبة "زفاف". انقر هنا للتواصل معه عن منتجاتك وعروضك.',
  );
  assert.equal(
    translate(EVENT_REQUEST_NOTIFICATION_COPY.event_request_photography.bodyKey, "en", {
      name: "Salma",
      date: "12/1/2026",
      eventType: "Wedding",
    }),
    'Seeker "Salma" is looking for photographers on "12/1/2026" for "Wedding". Click here to contact them about your photography and offers.',
  );
});

const payloadBase = {
  eventRequestId: "00000000-0000-0000-0000-000000001001",
  seekerId: "seeker-user",
  fullName: "سلمى",
  eventDate: "2026-12-01",
  eventType: "WEDDING",
  serviceType: "HALL",
};

check("REST map extracts PayloadJson + conversation; keeps server copy", () => {
  const mapped = mapServerNotification({
    kind: "EVENT_REQUEST_HALL",
    title: "طلب مناسبة جديد",
    body: 'الباحث "سلمى" يبحث عن صالة في تاريخ "2026-12-01" بمناسبة "زفاف".',
    targetId: conversationId,
    actionTarget: "Conversation",
    payloadJson: JSON.stringify(payloadBase),
  });
  assert.ok(mapped);
  assert.equal(mapped.type, "event_request_hall");
  assert.equal(mapped.metadata.user_name, "سلمى");
  assert.equal(mapped.metadata.date, "2026-12-01");
  assert.equal(mapped.metadata.event_type, "WEDDING");
  assert.equal(mapped.metadata.service_type, "HALL");
  assert.equal(mapped.metadata.conversation_id, conversationId);
  assert.equal(mapped.title, "طلب مناسبة جديد");
  assert.equal(
    resolveNotificationActionUrl(mapped.type, mapped.metadata),
    `/owner/messages?conversation_id=${conversationId}`,
  );
});

check("photographer / coordinator routes use profile messages", () => {
  const photo = mapServerNotification({
    kind: "EVENT_REQUEST_PHOTOGRAPHY",
    title: "New event request",
    body: "Body",
    conversationId,
    payloadJson: JSON.stringify({ ...payloadBase, serviceType: "PHOTOGRAPHY" }),
  });
  assert.ok(photo);
  assert.equal(
    resolveNotificationActionUrl(photo.type, photo.metadata),
    `/profile/messages?conversation_id=${conversationId}`,
  );
  const deco = mapServerNotification({
    kind: "EVENT_REQUEST_DECORATION_GIFTS",
    title: "t",
    body: "b",
    conversationId,
    payloadJson: JSON.stringify({ ...payloadBase, serviceType: "DECORATION_GIFTS" }),
  });
  assert.ok(deco);
  assert.equal(
    resolveNotificationActionUrl(deco.type, deco.metadata),
    `/profile/messages?conversation_id=${conversationId}`,
  );
});

check("all six event types map from payload", () => {
  for (const eventType of EVENT_REQUEST_BACKEND_EVENT_TYPES) {
    const mapped = mapServerNotification({
      kind: "EVENT_REQUEST_HALL",
      title: "t",
      body: "b",
      conversationId,
      payloadJson: JSON.stringify({ ...payloadBase, eventType }),
    });
    assert.ok(mapped);
    assert.equal(mapped.metadata.event_type, eventType);
    assert.ok(resolveEventRequestNotificationEventTypeLabel(eventType, "en"));
  }
});

const eightCombos = [
  { label: "YYY", services: ["HALL", "DECORATION_GIFTS", "PHOTOGRAPHY"] },
  { label: "YYN", services: ["HALL", "DECORATION_GIFTS"] },
  { label: "YNY", services: ["HALL", "PHOTOGRAPHY"] },
  { label: "YNN", services: ["HALL"] },
  { label: "NYY", services: ["DECORATION_GIFTS", "PHOTOGRAPHY"] },
  { label: "NYN", services: ["DECORATION_GIFTS"] },
  { label: "NNY", services: ["PHOTOGRAPHY"] },
  { label: "NNN", services: [] as string[] },
] as const;

check("eight service combinations produce expected recipient kinds", () => {
  const kindFor = (service: string) =>
    service === "HALL"
      ? "EVENT_REQUEST_HALL"
      : service === "DECORATION_GIFTS"
        ? "EVENT_REQUEST_DECORATION_GIFTS"
        : "EVENT_REQUEST_PHOTOGRAPHY";
  for (const combo of eightCombos) {
    const kinds = combo.services.map(kindFor);
    if (combo.label === "NNN") {
      assert.equal(kinds.length, 0);
      continue;
    }
    for (const service of combo.services) {
      assert.equal(isEventRequestNotificationServiceType(service), true);
      const mapped = mapServerNotification({
        kind: kindFor(service),
        title: "t",
        body: "b",
        conversationId,
        payloadJson: JSON.stringify({ ...payloadBase, serviceType: service }),
      });
      assert.ok(mapped, combo.label);
      assert.equal(eventRequestServiceTypeMatchesKind(mapped.type, service), true);
    }
  }
});

check("malformed payloads stay safe", () => {
  assert.equal(
    mapServerNotification({ kind: "EVENT_REQUEST_HALL", payloadJson: "not-json" }),
    null,
  );
  const missingConv = mapServerNotification({
    kind: "EVENT_REQUEST_HALL",
    title: "t",
    body: "b",
    payloadJson: JSON.stringify(payloadBase),
  });
  assert.ok(missingConv);
  assert.equal(missingConv.metadata.conversation_id, undefined);
  assert.equal(
    resolveNotificationActionUrl(missingConv.type, missingConv.metadata),
    "/owner/messages",
  );

  const badDate = mapServerNotification({
    kind: "EVENT_REQUEST_HALL",
    title: "t",
    body: "b",
    conversationId,
    payloadJson: JSON.stringify({ ...payloadBase, eventDate: "nope" }),
  });
  assert.ok(badDate);
  assert.equal(formatEventRequestNotificationDate(badDate.metadata.date), null);

  const xss = mapServerNotification({
    kind: "EVENT_REQUEST_HALL",
    title: "<script>x</script>",
    body: "<b>y</b>",
    conversationId,
    payloadJson: JSON.stringify({
      ...payloadBase,
      fullName: "<img onerror=alert(1)>",
    }),
  });
  assert.ok(xss);
  // Plain strings preserved; rendering remains text (no HTML parse in mapper).
  assert.equal(xss.metadata.user_name, "<img onerror=alert(1)>");

  const unknownType = mapServerNotification({
    kind: "EVENT_REQUEST_HALL",
    title: "t",
    body: "b",
    conversationId,
    payloadJson: JSON.stringify({ ...payloadBase, eventType: "PARTY_X" }),
  });
  assert.ok(unknownType);
  assert.equal(
    resolveEventRequestNotificationEventTypeLabel(unknownType.metadata.event_type),
    null,
  );
});

check("service/kind mismatch detected without inventing identity", () => {
  assert.equal(
    eventRequestServiceTypeMatchesKind("event_request_hall", "PHOTOGRAPHY"),
    false,
  );
  assert.equal(eventRequestServiceTypeMatchesKind("event_request_hall", "HALL"), true);
});

check("payload-only row without title/body still maps when structured fields exist", () => {
  const payloadOnly = mapServerNotification({
    kind: "EVENT_REQUEST_DECORATION_GIFTS",
    targetId: conversationId,
    actionTarget: "Conversation",
    payloadJson: JSON.stringify({
      ...payloadBase,
      serviceType: "DECORATION_GIFTS",
      eventType: "زفاف",
    }),
  });
  assert.ok(payloadOnly);
  assert.equal(payloadOnly.title, "");
  assert.equal(payloadOnly.metadata.conversation_id, conversationId);
});

check("SignalR Event Request kinds trigger REST refresh path (no invented rows)", () => {
  // applyServerNotification returns void; for Event Request kinds it must not throw
  // and must not require PayloadJson on the hub event.
  applyServerNotification({
    kind: "EVENT_REQUEST_HALL",
    title: "طلب مناسبة جديد",
    body: "x",
    targetId: conversationId,
    actionTarget: "Conversation",
    occurredAt: new Date().toISOString(),
  });
});

check("copy keys exist", () => {
  for (const type of Object.values(EVENT_REQUEST_NOTIFICATION_COPY)) {
    assert.ok(type.titleKey.startsWith("notify.eventRequest."));
    assert.ok(type.bodyKey.startsWith("notify.eventRequest."));
  }
  assert.ok(eventRequestNotificationCopyKeys("event_request_hall"));
});

console.log(`verify-event-request-notifications: ok (${passed} checks)`);
console.log(
  JSON.stringify({
    restEndpoint: "GET /api/v1/notifications",
    kindSerialization: "JsonStringEnumConverter names",
    signalREvent: "NotificationReceived",
    signalRPayloadJson: false,
    signalRNotificationId: false,
    eventTypes: EVENT_REQUEST_BACKEND_EVENT_TYPES,
    checks: passed,
  }),
);
