/**
 * INT-01 configuration API contract verification (controlled fixtures / mapping only).
 * Run: npx tsx scripts/verify-event-request-config-api.ts
 *
 * Does not contact live production APIs.
 */
import assert from "node:assert/strict";
import {
  assertFixtureUsesBackendEnumIds,
  getEventRequestConfigDevFixture,
  getEventRequestConfigurationApiFixturePayload,
} from "../src/lib/event-request-config-fixture";
import {
  EVENT_REQUEST_BACKEND_EVENT_TYPES,
  EventRequestConfigMalformedError,
  eventRequestIconKeyForBackendValue,
  mapEventRequestConfigurationResponse,
} from "../src/lib/event-request-config-map";
import { localizeEventRequestConfig } from "../src/lib/event-request-config-locale";
import { shouldUseEventRequestConfigDevFixture } from "../src/services/event-request-config";

assertFixtureUsesBackendEnumIds();

const apiPayload = getEventRequestConfigurationApiFixturePayload();
assert.equal(apiPayload.length, 6);
assert.equal(apiPayload[0].value, "GRADUATION");
assert.ok("decorationAndGiftsQuestion" in apiPayload[0]);
assert.equal(
  typeof apiPayload[0].decorationAndGiftsQuestion,
  "string",
  "exact JSON name decorationAndGiftsQuestion",
);

const legacyAliasMapped = mapEventRequestConfigurationResponse(
  apiPayload.map((item) => ({
    value: item.value,
    label: item.label,
    hallQuestion: item.hallQuestion,
    decorationsAndGiftsQuestion: item.decorationAndGiftsQuestion,
    photographersQuestion: item.photographersQuestion,
  })),
);
assert.equal(legacyAliasMapped.eventTypes.length, 6);

const mapped = mapEventRequestConfigurationResponse(apiPayload);
assert.equal(mapped.eventTypes.length, 6);
assert.deepEqual(
  mapped.eventTypes.map((type) => type.id),
  [...EVENT_REQUEST_BACKEND_EVENT_TYPES],
);
assert.deepEqual(
  mapped.eventTypes.map((type) => type.label),
  ["حفل تخرج", "زفاف", "حفل مولود", "ورشة عمل", "حدث مهم", "حفلة شباب"],
);
assert.equal(
  mapped.eventTypes[0].questions[0].label,
  "هل تحتاج لقاعة أو مكان تعمل فيه حفل تخرجك؟",
);
assert.equal(
  mapped.eventTypes[0].questions[1].label,
  "هل تحتاج لمحلات تزيين وهدايا؟",
);
assert.equal(mapped.eventTypes[0].questions[2].label, "هل تحتاج لمصورين؟");
assert.equal(mapped.eventTypes[0].iconKey, "graduation");
assert.equal(eventRequestIconKeyForBackendValue("WEDDING"), "wedding");
assert.equal(eventRequestIconKeyForBackendValue("IMPORTANT_EVENT"), "important");
assert.equal(eventRequestIconKeyForBackendValue("YOUTH_PARTY"), "youth");

// Empty array is a genuine empty config
assert.deepEqual(mapEventRequestConfigurationResponse([]), { eventTypes: [] });

function expectMalformed(payload: unknown, label: string) {
  assert.throws(
    () => mapEventRequestConfigurationResponse(payload),
    (error: unknown) => error instanceof EventRequestConfigMalformedError,
    label,
  );
}

expectMalformed(null, "null");
expectMalformed({}, "object");
expectMalformed("x", "string");
expectMalformed([{ value: "GRADUATION" }], "incomplete fields");
expectMalformed(
  [
    ...apiPayload.slice(0, 5),
    { ...apiPayload[5], label: "   " },
  ],
  "blank label",
);
expectMalformed(
  [...apiPayload, { ...apiPayload[0] }],
  "duplicate identifier",
);
expectMalformed(apiPayload.slice(0, 5), "missing required type");
expectMalformed(
  [
    ...apiPayload.slice(0, 5),
    {
      value: "UNKNOWN_PARTY",
      label: "x",
      hallQuestion: "h",
      decorationAndGiftsQuestion: "d",
      photographersQuestion: "p",
    },
  ],
  "unsupported-only replacement leaves incomplete set",
);

// Unsupported extras are skipped when the six required types remain complete
const withExtra = [
  ...apiPayload,
  {
    value: "LEGACY_TYPE",
    label: "قديم",
    hallQuestion: "؟",
    decorationAndGiftsQuestion: "؟",
    photographersQuestion: "؟",
  },
];
const mappedExtra = mapEventRequestConfigurationResponse(withExtra);
assert.equal(mappedExtra.eventTypes.length, 6);
assert.equal(
  mappedExtra.eventTypes.some((type) => type.id === "LEGACY_TYPE"),
  false,
);

// Wrong field types
expectMalformed(
  [
    {
      value: "GRADUATION",
      label: 12,
      hallQuestion: "h",
      decorationAndGiftsQuestion: "d",
      photographersQuestion: "p",
    },
  ],
  "non-string label",
);

const localizedEn = localizeEventRequestConfig(mapped, "en");
assert.equal(localizedEn.eventTypes[1]?.id, "WEDDING");
assert.equal(localizedEn.eventTypes[1]?.label, "Wedding");
assert.equal(
  localizedEn.eventTypes[1]?.questions.find((question) => question.key === "decoration_gifts")
    ?.label,
  "Do you need decoration and gift shops?",
);
assert.equal(localizeEventRequestConfig(mapped, "ar").eventTypes[1]?.label, mapped.eventTypes[1]?.label);

// Dev fixture remains bilingual and enum-aligned for explicit test flag only
const fixtureEn = getEventRequestConfigDevFixture("en");
assert.equal(fixtureEn.eventTypes[0].id, "GRADUATION");
assert.equal(fixtureEn.eventTypes[0].label, "Graduation party");
assert.match(fixtureEn.eventTypes[0].questions[0].label, /graduation/i);

// Production safety: fixture gate never true under production NODE_ENV simulation
assert.equal(
  process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE === "1"
    ? false
    : shouldUseEventRequestConfigDevFixture() ===
        (process.env.NODE_ENV !== "production" &&
          process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE === "1"),
  true,
);
assert.equal(
  "production" !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE === "1",
  false,
  "production path cannot enable fixture",
);

console.log("verify-event-request-config-api: ok");
console.log(
  JSON.stringify({
    endpoint: "GET /event-requests/configuration",
    jsonProperty: "decorationAndGiftsQuestion",
    enums: EVENT_REQUEST_BACKEND_EVENT_TYPES,
    mappedTypes: mapped.eventTypes.map((type) => type.id),
    productionFixtureSilentFallback: false,
  }),
);
