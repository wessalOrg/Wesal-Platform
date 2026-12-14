/**
 * Targeted verification for Event Request Tasks 2–4.
 * Run: npx tsx scripts/verify-event-request-form.ts
 */
import assert from "node:assert/strict";
import { ApiError } from "../src/lib/api-error";
import { getEventRequestConfigDevFixture } from "../src/lib/event-request-config-fixture";
import {
  formatEventRequestDateOnly,
  parseLocalIsoDate,
  resolveEventRequestQuestions,
  toLocalIsoDate,
  todayLocalIsoDate,
  validateEventRequestCoreFields,
  validateEventRequestForm,
  validateEventRequestServices,
} from "../src/lib/event-request-validation";
import {
  classifyEventRequestSubmitError,
  eventRequestSubmitErrorMessageKey,
  EventRequestSubmitUnavailableError,
  mapEventRequestSubmitFieldErrors,
  submitEventRequest,
} from "../src/services/event-request-submit";
import {
  createEmptyServiceAnswers,
  EVENT_REQUEST_SERVICE_KEYS,
  selectedServiceGroupsFromAnswers,
  type EventRequestServiceAnswer,
  type EventRequestServiceAnswers,
  type EventRequestFormValues,
} from "../src/types/event-request";

const fixtureAr = getEventRequestConfigDevFixture("ar");
const fixtureEn = getEventRequestConfigDevFixture("en");
const available = new Set(fixtureAr.eventTypes.map((type) => type.id));
const today = new Date(2026, 11, 10); // local Dec 10, 2026

const HALL_AR: Record<string, string> = {
  "GRADUATION": "هل تحتاج لقاعة أو مكان تعمل فيه حفل تخرجك؟",
  "WEDDING": "هل تحتاج لقاعة أو مكان تعمل فيه حفل زفافك؟",
  "NEWBORN": "هل تحتاج لقاعة أو مكان تعمل فيه حفل استقبال المولود؟",
  "WORKSHOP": "هل تحتاج لقاعة أو مكان تعمل فيه ورشة العمل؟",
  "IMPORTANT_EVENT": "هل تحتاج لقاعة أو مكان تعمل فيه الحدث؟",
  "YOUTH_PARTY": "هل تحتاج لقاعة أو مكان تعمل فيه الحفلة؟",
};

function withServices(
  services: EventRequestServiceAnswers,
  overrides: Partial<EventRequestFormValues> = {},
): EventRequestFormValues {
  return {
    fullName: "سارة أحمد",
    eventDate: "2026-12-11",
    eventTypeId: "GRADUATION",
    services,
    ...overrides,
  };
}

function answers(
  hall: EventRequestServiceAnswer,
  decoration: EventRequestServiceAnswer,
  photography: EventRequestServiceAnswer,
): EventRequestServiceAnswers {
  return {
    hall,
    decoration_gifts: decoration,
    photography,
  };
}

// --- Task 2 core fields ---
assert.equal(
  validateEventRequestCoreFields(
    { fullName: "", eventDate: "2026-12-11", eventTypeId: "GRADUATION" },
    available,
    today,
  ).fullName,
  "home.eventRequest.errors.fullNameRequired",
);
assert.equal(
  validateEventRequestCoreFields(
    { fullName: "   ", eventDate: "2026-12-11", eventTypeId: "GRADUATION" },
    available,
    today,
  ).fullName,
  "home.eventRequest.errors.fullNameRequired",
);
assert.equal(
  Object.keys(
    validateEventRequestCoreFields(
      { fullName: "Sara Ahmad", eventDate: "2026-12-11", eventTypeId: "GRADUATION" },
      available,
      today,
    ),
  ).length,
  0,
);
assert.equal(
  validateEventRequestCoreFields(
    { fullName: "Sara", eventDate: "2026-12-09", eventTypeId: "GRADUATION" },
    available,
    today,
  ).eventDate,
  "home.eventRequest.errors.eventDatePast",
);
assert.equal(
  Object.keys(
    validateEventRequestCoreFields(
      { fullName: "Sara", eventDate: "2026-12-10", eventTypeId: "GRADUATION" },
      available,
      today,
    ),
  ).length,
  0,
  "today allowed",
);

// --- Six event types: hall wording + shared decoration/photo ---
assert.equal(fixtureAr.eventTypes.length, 6);
for (const type of fixtureAr.eventTypes) {
  const questions = resolveEventRequestQuestions(type);
  assert.ok(questions, `questions required for ${type.id}`);
  assert.equal(questions!.length, 3);
  assert.equal(questions![0].key, "hall");
  assert.equal(questions![0].label, HALL_AR[type.id]);
  assert.equal(questions![1].label, "هل تحتاج لمحلات تزيين وهدايا؟");
  assert.equal(questions![2].label, "هل تحتاج لمصورين؟");
  // EN fixture keeps same ids with English wording
  const enType = fixtureEn.eventTypes.find((item) => item.id === type.id);
  assert.ok(enType);
  const enQuestions = resolveEventRequestQuestions(enType);
  assert.ok(enQuestions);
  assert.match(enQuestions![0].label, /hall|venue/i);
  assert.match(enQuestions![1].label, /decoration|gift/i);
  assert.match(enQuestions![2].label, /photo/i);
}

// Changing type does not require resetting answers — state is independent of labels.
const preserved = answers("yes", "no", "yes");
const graduationQuestions = resolveEventRequestQuestions(fixtureAr.eventTypes[0]);
const weddingQuestions = resolveEventRequestQuestions(fixtureAr.eventTypes[1]);
assert.notEqual(graduationQuestions![0].label, weddingQuestions![0].label);
assert.equal(
  validateEventRequestServices(preserved, weddingQuestions),
  null,
  "answers remain valid after type/label change",
);

// --- Eight complete Yes/No combinations ---
const completeCombos: Array<[EventRequestServiceAnswer, EventRequestServiceAnswer, EventRequestServiceAnswer, boolean]> = [
  ["yes", "yes", "yes", true],
  ["yes", "yes", "no", true],
  ["yes", "no", "yes", true],
  ["yes", "no", "no", true],
  ["no", "yes", "yes", true],
  ["no", "yes", "no", true],
  ["no", "no", "yes", true],
  ["no", "no", "no", false],
];

let validComplete = 0;
for (const [hall, decoration, photography, expectedValid] of completeCombos) {
  const error = validateEventRequestServices(
    answers(hall, decoration, photography),
    graduationQuestions,
  );
  const isValid = error === null;
  assert.equal(isValid, expectedValid, `${hall}/${decoration}/${photography}`);
  if (isValid) validComplete += 1;
}
assert.equal(validComplete, 7);

// --- All 27 tri-state combinations ---
const states: EventRequestServiceAnswer[] = ["unanswered", "yes", "no"];
let validTri = 0;
let totalTri = 0;
for (const hall of states) {
  for (const decoration of states) {
    for (const photography of states) {
      totalTri += 1;
      const error = validateEventRequestServices(
        answers(hall, decoration, photography),
        graduationQuestions,
      );
      if (error === null) validTri += 1;
    }
  }
}
assert.equal(totalTri, 27);
assert.equal(validTri, 7, "exactly seven tri-state combos satisfy service rules");

// Incomplete / all-no messages
assert.equal(
  validateEventRequestServices(createEmptyServiceAnswers(), graduationQuestions),
  "home.eventRequest.errors.servicesIncomplete",
);
assert.equal(
  validateEventRequestServices(answers("no", "no", "no"), graduationQuestions),
  "home.eventRequest.errors.servicesAtLeastOne",
);
assert.equal(
  validateEventRequestServices(answers("yes", "no", "no"), null),
  "home.eventRequest.errors.questionsUnavailable",
);

// Overall readiness
const ready = validateEventRequestForm(
  withServices(answers("yes", "no", "no")),
  available,
  graduationQuestions,
  today,
);
assert.equal(ready.isReady, true);
assert.equal(ready.servicesError, null);

const notReadyAllNo = validateEventRequestForm(
  withServices(answers("no", "no", "no")),
  available,
  graduationQuestions,
  today,
);
assert.equal(notReadyAllNo.isReady, false);
assert.equal(
  notReadyAllNo.servicesError,
  "home.eventRequest.errors.servicesAtLeastOne",
);

const notReadyCore = validateEventRequestForm(
  withServices(answers("yes", "yes", "yes"), { fullName: "" }),
  available,
  graduationQuestions,
  today,
);
assert.equal(notReadyCore.isReady, false);
assert.ok(notReadyCore.fieldErrors.fullName);

// Malformed questions rejected
assert.equal(
  resolveEventRequestQuestions({
    id: "broken",
    iconKey: "wedding",
    label: "x",
    questions: [{ key: "hall", label: "only one" }],
  }),
  null,
);

// Timezone-safe local parsing
const parsed = parseLocalIsoDate("2026-12-10");
assert.ok(parsed);
assert.equal(toLocalIsoDate(parsed), "2026-12-10");
assert.match(todayLocalIsoDate(), /^\d{4}-\d{2}-\d{2}$/);
assert.deepEqual([...EVENT_REQUEST_SERVICE_KEYS], [
  "hall",
  "decoration_gifts",
  "photography",
]);

// --- Task 4: readiness gates + submit helpers (mock / unavailable) ---
let readyCombos = 0;
for (const [hall, decoration, photography, expectedValid] of completeCombos) {
  const result = validateEventRequestForm(
    withServices(answers(hall, decoration, photography)),
    available,
    graduationQuestions,
    today,
  );
  if (expectedValid) {
    assert.equal(result.isReady, true, `ready ${hall}/${decoration}/${photography}`);
    readyCombos += 1;
  } else {
    assert.equal(result.isReady, false);
  }
}
assert.equal(readyCombos, 7);

assert.equal(
  classifyEventRequestSubmitError(new EventRequestSubmitUnavailableError()),
  "unavailable",
);
assert.equal(
  classifyEventRequestSubmitError(new ApiError("net", undefined)),
  "unconfirmed",
);
assert.equal(
  classifyEventRequestSubmitError(
    new ApiError("timeout", 0, {}, { code: "ECONNABORTED" }),
  ),
  "unconfirmed",
);

// Explicit readiness blockers for submit
assert.equal(
  validateEventRequestForm(
    withServices(answers("yes", "no", "no"), { fullName: "" }),
    available,
    graduationQuestions,
    today,
  ).isReady,
  false,
  "empty name blocks submit",
);
assert.equal(
  validateEventRequestForm(
    withServices(answers("yes", "no", "no"), { eventDate: "2026-12-01" }),
    available,
    graduationQuestions,
    today,
  ).isReady,
  false,
  "past date blocks submit",
);

// Shared calendar date formatting (no TZ day-shift)
assert.equal(formatEventRequestDateOnly("2026-12-01", "ar"), "1 / 12 / 2026");
assert.equal(formatEventRequestDateOnly("2026-12-01", "en"), "12/1/2026");
assert.equal(formatEventRequestDateOnly("2024-02-29", "en"), "2/29/2024");
assert.equal(formatEventRequestDateOnly("2025-02-29", "en"), null);
assert.equal(formatEventRequestDateOnly("2026-12-31", "ar"), "31 / 12 / 2026");
assert.equal(formatEventRequestDateOnly("2027-01-01", "ar"), "1 / 1 / 2027");
assert.equal(formatEventRequestDateOnly("not-a-date", "ar"), null);
assert.equal(toLocalIsoDate(parseLocalIsoDate("2026-12-01")!), "2026-12-01");
assert.equal(
  validateEventRequestCoreFields(
    { fullName: "Sara", eventDate: toLocalIsoDate(today), eventTypeId: "GRADUATION" },
    available,
    today,
  ).eventDate,
  undefined,
  "today remains selectable",
);
assert.equal(
  validateEventRequestForm(
    withServices(answers("yes", "no", "no"), { eventTypeId: null }),
    available,
    graduationQuestions,
    today,
  ).isReady,
  false,
  "missing type blocks submit",
);
assert.equal(
  validateEventRequestForm(
    withServices(createEmptyServiceAnswers()),
    available,
    graduationQuestions,
    today,
  ).isReady,
  false,
  "unanswered services block submit",
);
assert.equal(
  validateEventRequestForm(
    withServices(answers("yes", "no", "no")),
    available,
    null,
    today,
  ).isReady,
  false,
  "unavailable questions block submit",
);
assert.equal(
  classifyEventRequestSubmitError(new ApiError("auth", 401)),
  "unauthorized",
);
assert.equal(
  classifyEventRequestSubmitError(new ApiError("forbid", 403)),
  "forbidden",
);
assert.equal(
  classifyEventRequestSubmitError(new ApiError("limit", 429)),
  "rate_limit",
);
assert.equal(
  classifyEventRequestSubmitError(new ApiError("dup", 409)),
  "duplicate",
);
assert.equal(
  classifyEventRequestSubmitError(
    new ApiError("bad", 400, { FullName: ["required"] }),
  ),
  "validation",
);
assert.equal(
  eventRequestSubmitErrorMessageKey("network"),
  "home.eventRequest.submit.errors.network",
);

const mapped = mapEventRequestSubmitFieldErrors({
  FullName: ["bad name"],
  EventDate: ["bad date"],
  Hall: ["hall issue"],
});
assert.equal(
  mapped.mapped.fullName,
  "home.eventRequest.submit.errors.fields.fullName",
);
assert.equal(
  mapped.mapped.eventDate,
  "home.eventRequest.submit.errors.fields.eventDate",
);
assert.equal(mapped.mapped.hall, "home.eventRequest.submit.errors.fields.hall");
assert.equal(mapped.hasUnmappedValidationKeys, false);

assert.deepEqual(
  selectedServiceGroupsFromAnswers(answers("yes", "no", "yes")),
  ["hall", "photography"],
);

function shouldAllowDevSubmitMock() {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK === "1"
  );
}

async function verifySubmitTransport() {
  // Default path uses the shared API client (controlled interception; no live POST).
  const api = (await import("../src/lib/api")).default;
  const originalPost = api.post.bind(api);
  let postCount = 0;
  (api as unknown as { post: unknown }).post = async () => {
    postCount += 1;
    return {
      status: 201,
      data: {
        id: "22222222-2222-2222-2222-222222222222",
        createdAt: "2026-12-11T00:00:00+00:00",
        eventDate: "2026-12-20",
        eventType: "GRADUATION",
        eventTypeLabel: "حفل تخرج",
        servicesToNotify: ["HALL"],
      },
    };
  };
  try {
    if (shouldAllowDevSubmitMock()) {
      const mockResult = await submitEventRequest({
        fullName: "Sara",
        eventDate: "2026-12-20",
        eventTypeId: "GRADUATION",
        eventTypeLabel: "حفل تخرج",
        services: answers("yes", "no", "no"),
      });
      assert.ok(mockResult.id);
      assert.deepEqual(mockResult.notifiedGroups, ["hall"]);
    } else {
      const result = await submitEventRequest({
        fullName: "Sara",
        eventDate: "2026-12-20",
        eventTypeId: "GRADUATION",
        eventTypeLabel: "حفل تخرج",
        services: answers("yes", "no", "no"),
      });
      assert.equal(postCount, 1);
      assert.equal(result.id, "22222222-2222-2222-2222-222222222222");
      assert.deepEqual(result.notifiedGroups, ["hall"]);
    }
  } finally {
    api.post = originalPost;
  }

  // Injectable mock must return success once.
  const mockCalls: unknown[] = [];
  const mockSubmit = async (snapshot: {
    fullName: string;
    services: ReturnType<typeof answers>;
  }) => {
    mockCalls.push(snapshot);
    return {
      id: "mock-1",
      notifiedGroups: selectedServiceGroupsFromAnswers(snapshot.services),
    };
  };
  const mockResult = await mockSubmit({
    fullName: "Sara",
    services: answers("yes", "no", "yes"),
  });
  assert.equal(mockCalls.length, 1);
  assert.deepEqual(mockResult.notifiedGroups, ["hall", "photography"]);
}

void verifySubmitTransport()
  .then(() => {
    console.log("verify-event-request-form: ok");
    console.log(
      JSON.stringify({
        eventTypes: fixtureAr.eventTypes.length,
        triStateCombos: totalTri,
        validServiceCombos: validTri,
        completeValidCombos: validComplete,
        readySubmitCombos: readyCombos,
      }),
    );
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
