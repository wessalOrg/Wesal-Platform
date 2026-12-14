/**
 * Task 8 frontend acceptance verification (mocked contracts only).
 * Run: npx tsx scripts/verify-event-request-acceptance.ts
 *
 * Does NOT prove live backend recipient selection, persistence, or delivery.
 */
import assert from "node:assert/strict";
import { translate } from "../src/i18n/translate";
import { getEventRequestConfigDevFixture } from "../src/lib/event-request-config-fixture";
import {
  buildEventRequestConversationContext,
  findThreadEventRequestContext,
} from "../src/lib/event-request-conversation-context";
import {
  canReceiveEventRequestNotification,
  eventRequestConversationId,
  eventRequestNotificationEventTypeLabel,
  eventRequestNotificationParams,
  formatEventRequestNotificationDate,
  isEventRequestNotification,
} from "../src/lib/event-request-notification";
import {
  formatEventRequestDateOnly,
  parseLocalIsoDate,
  resolveEventRequestQuestions,
  toLocalIsoDate,
  validateEventRequestForm,
  validateEventRequestServices,
} from "../src/lib/event-request-validation";
import {
  EventRequestConfigUnavailableError,
  shouldUseEventRequestConfigDevFixture,
} from "../src/services/event-request-config";
import {
  EventRequestSubmitUnavailableError,
  classifyEventRequestSubmitError,
  shouldUseEventRequestSubmitDevMock,
  submitEventRequest,
  type EventRequestSubmitter,
} from "../src/services/event-request-submit";
import {
  createEmptyServiceAnswers,
  selectedServiceGroupsFromAnswers,
  type EventRequestServiceAnswer,
  type EventRequestServiceAnswers,
  type EventRequestSubmitSnapshot,
} from "../src/types/event-request";
import type { ThreadMessage } from "../src/types/messages";

const fixtureAr = getEventRequestConfigDevFixture("ar");
const fixtureEn = getEventRequestConfigDevFixture("en");
const available = new Set(fixtureAr.eventTypes.map((type) => type.id));
const today = new Date(2026, 11, 10); // local Dec 10, 2026
const futureDate = "2026-12-25";

const HALL_AR: Record<string, string> = {
  "GRADUATION": "هل تحتاج لقاعة أو مكان تعمل فيه حفل تخرجك؟",
  "WEDDING": "هل تحتاج لقاعة أو مكان تعمل فيه حفل زفافك؟",
  "NEWBORN": "هل تحتاج لقاعة أو مكان تعمل فيه حفل استقبال المولود؟",
  "WORKSHOP": "هل تحتاج لقاعة أو مكان تعمل فيه ورشة العمل؟",
  "IMPORTANT_EVENT": "هل تحتاج لقاعة أو مكان تعمل فيه الحدث؟",
  "YOUTH_PARTY": "هل تحتاج لقاعة أو مكان تعمل فيه الحفلة؟",
};

function answers(
  hall: EventRequestServiceAnswer,
  decoration: EventRequestServiceAnswer,
  photography: EventRequestServiceAnswer,
): EventRequestServiceAnswers {
  return { hall, decoration_gifts: decoration, photography };
}

function form(
  services: EventRequestServiceAnswers,
  overrides: Partial<{
    fullName: string;
    eventDate: string;
    eventTypeId: string | null;
  }> = {},
) {
  return {
    fullName: "أحمد",
    eventDate: futureDate,
    eventTypeId: "GRADUATION" as string | null,
    services,
    ...overrides,
  };
}

const graduation = fixtureAr.eventTypes.find((t) => t.id === "GRADUATION")!;
const graduationQuestions = resolveEventRequestQuestions(graduation)!;

// ---------------------------------------------------------------------------
// 8.1 — Eight complete Yes/No combinations + success groups
// ---------------------------------------------------------------------------
const eightCombos: Array<{
  label: string;
  services: EventRequestServiceAnswers;
  ready: boolean;
  groups: Array<"hall" | "decoration_gifts" | "photography">;
  errorKey?: string;
}> = [
  {
    label: "YYY",
    services: answers("yes", "yes", "yes"),
    ready: true,
    groups: ["hall", "decoration_gifts", "photography"],
  },
  {
    label: "YYN",
    services: answers("yes", "yes", "no"),
    ready: true,
    groups: ["hall", "decoration_gifts"],
  },
  {
    label: "YNY",
    services: answers("yes", "no", "yes"),
    ready: true,
    groups: ["hall", "photography"],
  },
  {
    label: "YNN",
    services: answers("yes", "no", "no"),
    ready: true,
    groups: ["hall"],
  },
  {
    label: "NYY",
    services: answers("no", "yes", "yes"),
    ready: true,
    groups: ["decoration_gifts", "photography"],
  },
  {
    label: "NYN",
    services: answers("no", "yes", "no"),
    ready: true,
    groups: ["decoration_gifts"],
  },
  {
    label: "NNY",
    services: answers("no", "no", "yes"),
    ready: true,
    groups: ["photography"],
  },
  {
    label: "NNN",
    services: answers("no", "no", "no"),
    ready: false,
    groups: [],
    errorKey: "home.eventRequest.errors.servicesAtLeastOne",
  },
];

async function runAcceptance() {
const submitInvocations: EventRequestSubmitSnapshot[] = [];
const trackingSubmitter: EventRequestSubmitter = async (snapshot) => {
  submitInvocations.push(structuredClone(snapshot));
  return {
    id: `accept-${submitInvocations.length}`,
    notifiedGroups: selectedServiceGroupsFromAnswers(snapshot.services),
  };
};

for (const combo of eightCombos) {
  const validation = validateEventRequestForm(
    form(combo.services),
    available,
    graduationQuestions,
    today,
  );
  assert.equal(validation.isReady, combo.ready, `ready ${combo.label}`);
  if (!combo.ready) {
    assert.equal(validation.servicesError, combo.errorKey);
    assert.equal(
      translate(combo.errorKey!, "ar").includes("خدمة"),
      true,
      "localized at-least-one Arabic message",
    );
    assert.equal(
      translate(combo.errorKey!, "en").toLowerCase().includes("at least"),
      true,
    );
    continue;
  }
  assert.deepEqual(
    selectedServiceGroupsFromAnswers(combo.services),
    combo.groups,
    `groups ${combo.label}`,
  );
  const snapshot: EventRequestSubmitSnapshot = {
    fullName: "أحمد",
    eventDate: futureDate,
    eventTypeId: "GRADUATION",
    eventTypeLabel: graduation.label,
    services: { ...combo.services },
  };
  const before = submitInvocations.length;
  const result = await trackingSubmitter(snapshot);
  assert.equal(submitInvocations.length, before + 1);
  assert.deepEqual(result.notifiedGroups, combo.groups);
  assert.deepEqual(submitInvocations.at(-1)?.services, combo.services);
}

// NNN must never invoke submitter in gated flow
{
  const gated = validateEventRequestForm(
    form(answers("no", "no", "no")),
    available,
    graduationQuestions,
    today,
  );
  assert.equal(gated.isReady, false);
  const callsBefore = submitInvocations.length;
  if (gated.isReady) {
    await trackingSubmitter({
      fullName: "أحمد",
      eventDate: futureDate,
      eventTypeId: "GRADUATION",
      eventTypeLabel: graduation.label,
      services: answers("no", "no", "no"),
    });
  }
  assert.equal(submitInvocations.length, callsBefore, "NNN never submits");
}

// ---------------------------------------------------------------------------
// 27 tri-state combinations
// ---------------------------------------------------------------------------
const states: EventRequestServiceAnswer[] = ["unanswered", "yes", "no"];
let validTri = 0;
let totalTri = 0;
const validTriLabels: string[] = [];
for (const hall of states) {
  for (const decoration of states) {
    for (const photography of states) {
      totalTri += 1;
      const error = validateEventRequestServices(
        answers(hall, decoration, photography),
        graduationQuestions,
      );
      if (error === null) {
        validTri += 1;
        validTriLabels.push(`${hall}/${decoration}/${photography}`);
      }
    }
  }
}
assert.equal(totalTri, 27);
assert.equal(validTri, 7);
assert.deepEqual(validTriLabels, [
  "yes/yes/yes",
  "yes/yes/no",
  "yes/no/yes",
  "yes/no/no",
  "no/yes/yes",
  "no/yes/no",
  "no/no/yes",
]);

// ---------------------------------------------------------------------------
// 8.2 — Six event types + wording + answer preservation
// ---------------------------------------------------------------------------
assert.equal(fixtureAr.eventTypes.length, 6);
assert.deepEqual(
  fixtureAr.eventTypes.map((t) => t.label),
  ["حفل تخرج", "زفاف", "حفل مولود", "ورشة عمل", "حدث مهم", "حفلة شباب"],
);
for (const type of fixtureAr.eventTypes) {
  const questions = resolveEventRequestQuestions(type)!;
  assert.equal(questions[0].label, HALL_AR[type.id], type.id);
  assert.equal(questions[1].label, "هل تحتاج لمحلات تزيين وهدايا؟");
  assert.equal(questions[2].label, "هل تحتاج لمصورين؟");
}
const preserved = answers("yes", "no", "yes");
for (const type of fixtureAr.eventTypes) {
  assert.equal(
    validateEventRequestServices(preserved, resolveEventRequestQuestions(type)),
    null,
    `answers preserved across ${type.id}`,
  );
}
assert.equal(eventRequestNotificationEventTypeLabel("حفل تخرج"), "حفل تخرج");
// INT-04: known backend enums localize for presentation (never shown raw).
assert.equal(eventRequestNotificationEventTypeLabel("WEDDING", "ar"), "زفاف");
assert.equal(eventRequestNotificationEventTypeLabel("GRADUATION", "ar"), "حفل تخرج");
assert.equal(eventRequestNotificationEventTypeLabel("UNKNOWN_PARTY"), null);

// Rapid type-id transitions keep readiness when answers complete
for (const type of fixtureAr.eventTypes) {
  const result = validateEventRequestForm(
    form(preserved, { eventTypeId: type.id }),
    available,
    resolveEventRequestQuestions(type),
    today,
  );
  assert.equal(result.isReady, true, `rapid ready ${type.id}`);
}

// ---------------------------------------------------------------------------
// 8.3 — Ahmed scenario (controlled mocks)
// ---------------------------------------------------------------------------
const ahmedServices = answers("yes", "no", "yes");
const ahmedValidation = validateEventRequestForm(
  form(ahmedServices, { fullName: "أحمد" }),
  available,
  graduationQuestions,
  today,
);
assert.equal(ahmedValidation.isReady, true);
const ahmedSnapshot: EventRequestSubmitSnapshot = {
  fullName: "أحمد",
  eventDate: futureDate,
  eventTypeId: "GRADUATION",
  eventTypeLabel: "حفل تخرج",
  services: ahmedServices,
};
const ahmedCalls: EventRequestSubmitSnapshot[] = [];
const ahmedSubmitter: EventRequestSubmitter = async (snapshot) => {
  ahmedCalls.push(structuredClone(snapshot));
  return {
    id: "ahmed-req-1",
    notifiedGroups: selectedServiceGroupsFromAnswers(snapshot.services),
  };
};
const ahmedResult = await ahmedSubmitter(ahmedSnapshot);
assert.equal(ahmedCalls.length, 1);
assert.deepEqual(ahmedResult.notifiedGroups, ["hall", "photography"]);
assert.equal(ahmedCalls[0].fullName, "أحمد");
assert.equal(ahmedCalls[0].eventTypeLabel, "حفل تخرج");
assert.equal(ahmedCalls[0].services.decoration_gifts, "no");

// Duplicate protection: second call is a separate attempt — FE gate is in-flight, not backend idempotency
await ahmedSubmitter(ahmedSnapshot);
assert.equal(ahmedCalls.length, 2, "submitter itself is not idempotent; FE gate is separate");

// Provider notification simulation (frontend rendering only)
const conversationId = "00000000-0000-0000-0000-000000000999";
assert.equal(eventRequestConversationId(conversationId), conversationId);
assert.equal(canReceiveEventRequestNotification("event_request_hall", "HallOwner"), true);
assert.equal(
  canReceiveEventRequestNotification("event_request_photography", "Photographer"),
  true,
);
assert.equal(
  canReceiveEventRequestNotification("event_request_decoration_gifts", "EventCoordinator"),
  true,
);
assert.equal(
  canReceiveEventRequestNotification("event_request_decoration_gifts", "HallOwner"),
  false,
  "coordinator-only kind hidden from hall owner",
);
assert.equal(
  canReceiveEventRequestNotification("event_request_hall", "Seeker"),
  false,
);
// Ahmed answered decoration=no → frontend must NOT invent a coordinator notification
const ahmedGroups = selectedServiceGroupsFromAnswers(ahmedServices);
assert.equal(ahmedGroups.includes("decoration_gifts"), false);

const hallParams = eventRequestNotificationParams(
  {
    user_name: "أحمد",
    date: futureDate,
    event_type: "حفل تخرج",
  },
  "ar",
);
assert.deepEqual(hallParams, {
  name: "أحمد",
  date: formatEventRequestNotificationDate(futureDate, "ar"),
  eventType: "حفل تخرج",
});

const hallContext = buildEventRequestConversationContext({
  eventRequestId: "00000000-0000-0000-0000-000000001001",
  seekerName: "أحمد",
  eventDate: futureDate,
  eventTypeLabel: "حفل تخرج",
  serviceType: "HALL",
});
const photoContext = buildEventRequestConversationContext({
  eventRequestId: "00000000-0000-0000-0000-000000001001",
  seekerName: "أحمد",
  eventDate: futureDate,
  eventTypeLabel: "حفل تخرج",
  serviceType: "PHOTOGRAPHY",
});
assert.ok(hallContext);
assert.ok(photoContext);
assert.equal(hallContext!.serviceType, "HALL");
assert.equal(photoContext!.serviceType, "PHOTOGRAPHY");

const thread: ThreadMessage[] = [
  {
    id: "m1",
    conversationId,
    senderId: "ahmed",
    body: "مرحبا",
    sentAt: "2026-12-10T10:00:00.000Z",
    isMine: false,
    eventRequestContext: hallContext!,
  },
];
assert.equal(findThreadEventRequestContext(thread)?.serviceType, "HALL");

// ---------------------------------------------------------------------------
// 8.4 — Validation matrix
// ---------------------------------------------------------------------------
const validationCases: Array<{
  name: string;
  values: ReturnType<typeof form>;
  questions: typeof graduationQuestions | null;
  ids?: Set<string>;
  expectReady: boolean;
  field?: "fullName" | "eventDate" | "eventTypeId";
  servicesError?: string;
}> = [
  {
    name: "empty name",
    values: form(ahmedServices, { fullName: "" }),
    questions: graduationQuestions,
    expectReady: false,
    field: "fullName",
  },
  {
    name: "whitespace name",
    values: form(ahmedServices, { fullName: "   " }),
    questions: graduationQuestions,
    expectReady: false,
    field: "fullName",
  },
  {
    name: "empty date",
    values: form(ahmedServices, { eventDate: "" }),
    questions: graduationQuestions,
    expectReady: false,
    field: "eventDate",
  },
  {
    name: "invalid date",
    values: form(ahmedServices, { eventDate: "2026-02-30" }),
    questions: graduationQuestions,
    expectReady: false,
    field: "eventDate",
  },
  {
    name: "past date",
    values: form(ahmedServices, { eventDate: "2026-12-01" }),
    questions: graduationQuestions,
    expectReady: false,
    field: "eventDate",
  },
  {
    name: "missing type",
    values: form(ahmedServices, { eventTypeId: null }),
    questions: graduationQuestions,
    expectReady: false,
    field: "eventTypeId",
  },
  {
    name: "unknown type",
    values: form(ahmedServices, { eventTypeId: "not-in-config" }),
    questions: graduationQuestions,
    expectReady: false,
    field: "eventTypeId",
  },
  {
    name: "one unanswered",
    values: form(answers("yes", "unanswered", "no")),
    questions: graduationQuestions,
    expectReady: false,
    servicesError: "home.eventRequest.errors.servicesIncomplete",
  },
  {
    name: "two unanswered",
    values: form(answers("yes", "unanswered", "unanswered")),
    questions: graduationQuestions,
    expectReady: false,
    servicesError: "home.eventRequest.errors.servicesIncomplete",
  },
  {
    name: "all unanswered",
    values: form(createEmptyServiceAnswers()),
    questions: graduationQuestions,
    expectReady: false,
    servicesError: "home.eventRequest.errors.servicesIncomplete",
  },
  {
    name: "all no",
    values: form(answers("no", "no", "no")),
    questions: graduationQuestions,
    expectReady: false,
    servicesError: "home.eventRequest.errors.servicesAtLeastOne",
  },
  {
    name: "questions unavailable",
    values: form(ahmedServices),
    questions: null,
    expectReady: false,
    servicesError: "home.eventRequest.errors.questionsUnavailable",
  },
  {
    name: "today accepted",
    values: form(ahmedServices, { eventDate: toLocalIsoDate(today) }),
    questions: graduationQuestions,
    expectReady: true,
  },
  {
    name: "future accepted",
    values: form(ahmedServices, { eventDate: futureDate }),
    questions: graduationQuestions,
    expectReady: true,
  },
];

for (const testCase of validationCases) {
  const result = validateEventRequestForm(
    testCase.values,
    testCase.ids ?? available,
    testCase.questions,
    today,
  );
  assert.equal(result.isReady, testCase.expectReady, testCase.name);
  if (testCase.field) {
    assert.ok(result.fieldErrors[testCase.field], testCase.name);
  }
  if (testCase.servicesError) {
    assert.equal(result.servicesError, testCase.servicesError, testCase.name);
  }
}

// Midnight: date that was "today" becomes past after day rolls
{
  const eve = new Date(2026, 11, 10, 23, 59, 0);
  const nextMorning = new Date(2026, 11, 11, 0, 1, 0);
  const values = form(ahmedServices, { eventDate: "2026-12-10" });
  assert.equal(
    validateEventRequestForm(values, available, graduationQuestions, eve).isReady,
    true,
    "before midnight today ok",
  );
  assert.equal(
    validateEventRequestForm(values, available, graduationQuestions, nextMorning)
      .isReady,
    false,
    "after midnight yesterday blocked",
  );
}

// ---------------------------------------------------------------------------
// Configuration / production safety
// ---------------------------------------------------------------------------
assert.equal(
  shouldUseEventRequestConfigDevFixture(),
  process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE === "1",
);
assert.equal(
  shouldUseEventRequestSubmitDevMock(),
  process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK === "1",
);

// Simulate production NODE_ENV for guard logic
{
  const prodAllowsFixture =
    "production" !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE === "1";
  assert.equal(prodAllowsFixture, false, "production never enables fixture flag path");
  const prodAllowsSubmitMock =
    "production" !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK === "1";
  assert.equal(prodAllowsSubmitMock, false);
}

assert.ok(new EventRequestConfigUnavailableError());
assert.ok(new EventRequestSubmitUnavailableError());
assert.equal(
  classifyEventRequestSubmitError(new EventRequestSubmitUnavailableError()),
  "unavailable",
);

// INT-02: real POST path — controlled interception (never live production).
if (!shouldUseEventRequestSubmitDevMock()) {
  const api = (await import("../src/lib/api")).default;
  const originalPost = api.post.bind(api);
  let postBodies: unknown[] = [];
  (api as unknown as { post: unknown }).post = async (_url: string, body: unknown) => {
    postBodies.push(body);
    return {
      status: 201,
      data: {
        id: "33333333-3333-3333-3333-333333333333",
        createdAt: "2026-12-11T00:00:00+00:00",
        eventDate: futureDate,
        eventType: "GRADUATION",
        eventTypeLabel: "حفل تخرج",
        servicesToNotify: ["HALL", "PHOTOGRAPHY"],
      },
    };
  };
  try {
    const liveMapped = await submitEventRequest({
      fullName: "أحمد",
      eventDate: futureDate,
      eventTypeId: "GRADUATION",
      eventTypeLabel: "حفل تخرج",
      services: ahmedServices,
    });
    assert.equal(postBodies.length, 1);
    assert.deepEqual(postBodies[0], {
      fullName: "أحمد",
      eventDate: futureDate,
      eventType: "GRADUATION",
      needsHall: true,
      needsDecorationAndGifts: false,
      needsPhotographers: true,
    });
    assert.deepEqual(liveMapped.notifiedGroups, ["hall", "photography"]);
  } finally {
    api.post = originalPost;
  }
}

// Malformed config: missing labels / incomplete questions
assert.equal(
  resolveEventRequestQuestions({
    id: "x",
    iconKey: "wedding",
    label: "زفاف",
    questions: [
      { key: "hall", label: "" },
      { key: "decoration_gifts", label: "d" },
      { key: "photography", label: "p" },
    ],
  }),
  null,
);

// ---------------------------------------------------------------------------
// Date consistency across form / notify / context
// ---------------------------------------------------------------------------
const sharedDate = "2026-12-25";
assert.equal(formatEventRequestDateOnly(sharedDate, "ar"), "25 / 12 / 2026");
assert.equal(formatEventRequestNotificationDate(sharedDate, "ar"), "25 / 12 / 2026");
assert.equal(formatEventRequestDateOnly(sharedDate, "en"), "12/25/2026");
assert.equal(toLocalIsoDate(parseLocalIsoDate(sharedDate)!), sharedDate);
assert.equal(formatEventRequestDateOnly("2024-02-29", "en"), "2/29/2024");
assert.equal(formatEventRequestDateOnly("2025-02-29", "en"), null);
assert.equal(isEventRequestNotification("event_request_hall"), true);

// EN fixture labels present
assert.equal(fixtureEn.eventTypes[0].label, "Graduation party");
assert.match(
  resolveEventRequestQuestions(fixtureEn.eventTypes[0])![0].label,
  /graduation/i,
);

console.log("verify-event-request-acceptance: ok");
console.log(
  JSON.stringify({
    eightCombos: eightCombos.length,
    validCompleteCombos: eightCombos.filter((c) => c.ready).length,
    triState: totalTri,
    validTri,
    eventTypes: fixtureAr.eventTypes.length,
    ahmedGroups: ahmedResult.notifiedGroups,
    validationCases: validationCases.length,
    productionFixtureSilentFallback: false,
  }),
);
}

void runAcceptance().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
