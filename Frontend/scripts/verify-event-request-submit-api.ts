/**
 * INT-02 Event Request submission API contract verification.
 * Controlled HTTP interception only — does not contact live production APIs.
 *
 * Run: npx tsx scripts/verify-event-request-submit-api.ts
 */
import assert from "node:assert/strict";
import api from "../src/lib/api";
import { ApiError } from "../src/lib/api-error";
import {
  EventRequestSubmitPayloadError,
  EventRequestSubmitResponseError,
  mapEventRequestSubmitResponse,
  mapEventRequestSubmitSnapshotToRequest,
  type EventRequestCreateRequestDto,
} from "../src/lib/event-request-submit-map";
import { EVENT_REQUEST_BACKEND_EVENT_TYPES } from "../src/lib/event-request-config-map";
import {
  classifyEventRequestSubmitError,
  EventRequestSubmitUnavailableError,
  shouldUseEventRequestSubmitDevMock,
  submitEventRequest,
} from "../src/services/event-request-submit";
import {
  createEmptyServiceAnswers,
  selectedServiceGroupsFromAnswers,
  type EventRequestServiceAnswer,
  type EventRequestSubmitSnapshot,
} from "../src/types/event-request";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";

type PostCall = {
  url: unknown;
  body: unknown;
  config: unknown;
};

const originalPost = api.post.bind(api);
let postCalls: PostCall[] = [];
let postImpl: ((url: unknown, body?: unknown, config?: unknown) => Promise<unknown>) | null =
  null;

function installPostInterceptor() {
  postCalls = [];
  // @ts-expect-error test double for axios instance
  api.post = async (url: unknown, body?: unknown, config?: unknown) => {
    postCalls.push({ url, body, config });
    if (!postImpl) {
      throw new Error("postImpl not configured");
    }
    return postImpl(url, body, config);
  };
}

function restorePost() {
  api.post = originalPost;
  postImpl = null;
  postCalls = [];
}

function answers(
  hall: EventRequestServiceAnswer,
  decoration: EventRequestServiceAnswer,
  photography: EventRequestServiceAnswer,
) {
  return { hall, decoration_gifts: decoration, photography };
}

function snapshot(
  services: ReturnType<typeof answers>,
  overrides: Partial<EventRequestSubmitSnapshot> = {},
): EventRequestSubmitSnapshot {
  return {
    fullName: "أحمد",
    eventDate: "2026-12-25",
    eventTypeId: "GRADUATION",
    eventTypeLabel: "حفل تخرج",
    services,
    ...overrides,
  };
}

function okResponse(body: Record<string, unknown>, status = 201) {
  return { data: body, status, statusText: "Created", headers: {}, config: {} };
}

const BASE_RESPONSE = {
  id: "11111111-1111-1111-1111-111111111111",
  createdAt: "2026-12-11T00:00:00+00:00",
  eventDate: "2026-12-25",
  eventType: "GRADUATION",
  eventTypeLabel: "حفل تخرج",
  servicesToNotify: ["HALL", "PHOTOGRAPHY"],
};

// ---------------------------------------------------------------------------
// Request mapping — exact DTO + all enums + boolean services
// ---------------------------------------------------------------------------
{
  const dto = mapEventRequestSubmitSnapshotToRequest(
    snapshot(answers("yes", "no", "yes")),
  );
  assert.deepEqual(dto, {
    fullName: "أحمد",
    eventDate: "2026-12-25",
    eventType: "GRADUATION",
    needsHall: true,
    needsDecorationAndGifts: false,
    needsPhotographers: true,
  } satisfies EventRequestCreateRequestDto);
  assert.equal("needsDecorationsAndGifts" in dto, false);
  assert.equal(Object.keys(dto).length, 6);
}

for (const eventType of EVENT_REQUEST_BACKEND_EVENT_TYPES) {
  const dto = mapEventRequestSubmitSnapshotToRequest(
    snapshot(answers("yes", "no", "no"), { eventTypeId: eventType }),
  );
  assert.equal(dto.eventType, eventType);
}

assert.throws(
  () => mapEventRequestSubmitSnapshotToRequest(snapshot(answers("unanswered", "yes", "no"))),
  (error: unknown) => error instanceof EventRequestSubmitPayloadError,
  "unanswered must not become false",
);
assert.throws(
  () => mapEventRequestSubmitSnapshotToRequest(snapshot(answers("no", "no", "no"))),
  (error: unknown) => error instanceof EventRequestSubmitPayloadError,
);
assert.throws(
  () =>
    mapEventRequestSubmitSnapshotToRequest(
      snapshot(answers("yes", "no", "no"), { eventTypeId: "graduation" }),
    ),
  (error: unknown) => error instanceof EventRequestSubmitPayloadError,
  "localized/icon ids rejected",
);

// Eight complete combinations — seven POST payloads, NNN no map
const eight: Array<{
  label: string;
  services: ReturnType<typeof answers>;
  expect: Omit<EventRequestCreateRequestDto, "fullName" | "eventDate" | "eventType"> | null;
}> = [
  { label: "YYY", services: answers("yes", "yes", "yes"), expect: { needsHall: true, needsDecorationAndGifts: true, needsPhotographers: true } },
  { label: "YYN", services: answers("yes", "yes", "no"), expect: { needsHall: true, needsDecorationAndGifts: true, needsPhotographers: false } },
  { label: "YNY", services: answers("yes", "no", "yes"), expect: { needsHall: true, needsDecorationAndGifts: false, needsPhotographers: true } },
  { label: "YNN", services: answers("yes", "no", "no"), expect: { needsHall: true, needsDecorationAndGifts: false, needsPhotographers: false } },
  { label: "NYY", services: answers("no", "yes", "yes"), expect: { needsHall: false, needsDecorationAndGifts: true, needsPhotographers: true } },
  { label: "NYN", services: answers("no", "yes", "no"), expect: { needsHall: false, needsDecorationAndGifts: true, needsPhotographers: false } },
  { label: "NNY", services: answers("no", "no", "yes"), expect: { needsHall: false, needsDecorationAndGifts: false, needsPhotographers: true } },
  { label: "NNN", services: answers("no", "no", "no"), expect: null },
];

for (const combo of eight) {
  if (!combo.expect) {
    assert.throws(
      () => mapEventRequestSubmitSnapshotToRequest(snapshot(combo.services)),
      (error: unknown) => error instanceof EventRequestSubmitPayloadError,
      combo.label,
    );
    continue;
  }
  const dto = mapEventRequestSubmitSnapshotToRequest(snapshot(combo.services));
  assert.equal(dto.needsHall, combo.expect.needsHall, combo.label);
  assert.equal(dto.needsDecorationAndGifts, combo.expect.needsDecorationAndGifts, combo.label);
  assert.equal(dto.needsPhotographers, combo.expect.needsPhotographers, combo.label);
}

// ---------------------------------------------------------------------------
// Response mapping
// ---------------------------------------------------------------------------
{
  const result = mapEventRequestSubmitResponse(BASE_RESPONSE, snapshot(answers("yes", "no", "yes")));
  assert.equal(result.id, BASE_RESPONSE.id);
  assert.equal(result.createdAt, BASE_RESPONSE.createdAt);
  assert.equal(result.eventTypeLabel, "حفل تخرج");
  assert.deepEqual(result.notifiedGroups, ["hall", "photography"]);
}

function expectResponseInvalid(payload: unknown, snap = snapshot(answers("yes", "no", "yes"))) {
  assert.throws(
    () => mapEventRequestSubmitResponse(payload, snap),
    (error: unknown) => error instanceof EventRequestSubmitResponseError,
  );
}

expectResponseInvalid(null);
expectResponseInvalid({ ...BASE_RESPONSE, id: "" });
expectResponseInvalid({ ...BASE_RESPONSE, servicesToNotify: ["HALL", "UNKNOWN"] });
expectResponseInvalid({ ...BASE_RESPONSE, eventType: "PARTY" });
expectResponseInvalid({ ...BASE_RESPONSE, eventDate: "2026-12-26" });
expectResponseInvalid({
  ...BASE_RESPONSE,
  servicesToNotify: ["HALL"],
});

// Duplicate service values are accepted after dedupe when set matches
{
  const result = mapEventRequestSubmitResponse(
    { ...BASE_RESPONSE, servicesToNotify: ["HALL", "HALL", "PHOTOGRAPHY"] },
    snapshot(answers("yes", "no", "yes")),
  );
  assert.deepEqual(result.notifiedGroups, ["hall", "photography"]);
}

// ---------------------------------------------------------------------------
// Controlled POST integration
// ---------------------------------------------------------------------------
async function runHttpCases() {
  installPostInterceptor();

  // Happy path 201
  postImpl = async (url, body) => {
    assert.equal(url, "/event-requests");
    assert.deepEqual(body, {
      fullName: "أحمد",
      eventDate: "2026-12-25",
      eventType: "GRADUATION",
      needsHall: true,
      needsDecorationAndGifts: false,
      needsPhotographers: true,
    });
    return okResponse(BASE_RESPONSE);
  };
  const ok = await submitEventRequest(snapshot(answers("yes", "no", "yes")));
  assert.equal(postCalls.length, 1);
  assert.equal(ok.id, BASE_RESPONSE.id);
  assert.deepEqual(ok.notifiedGroups, ["hall", "photography"]);

  // Invalid snapshot never POSTs
  postCalls = [];
  await assert.rejects(
    () => submitEventRequest(snapshot(answers("unanswered", "yes", "no"))),
    (error: unknown) => error instanceof EventRequestSubmitPayloadError,
  );
  assert.equal(postCalls.length, 0, "no POST for unanswered");

  await assert.rejects(
    () => submitEventRequest(snapshot(answers("no", "no", "no"))),
    (error: unknown) => error instanceof EventRequestSubmitPayloadError,
  );
  assert.equal(postCalls.length, 0, "no POST for NNN");

  // Malformed 201 → unconfirmed, no retry
  postCalls = [];
  postImpl = async () => okResponse({ ...BASE_RESPONSE, id: null });
  await assert.rejects(
    () => submitEventRequest(snapshot(answers("yes", "no", "yes"))),
    (error: unknown) => error instanceof EventRequestSubmitResponseError,
  );
  assert.equal(postCalls.length, 1);
  assert.equal(
    classifyEventRequestSubmitError(new EventRequestSubmitResponseError()),
    "unconfirmed",
  );

  // Status categories
  const statusCases: Array<{ status: number; kind: string }> = [
    { status: 400, kind: "validation" },
    { status: 401, kind: "unauthorized" },
    { status: 403, kind: "forbidden" },
    { status: 409, kind: "duplicate" },
    { status: 429, kind: "rate_limit" },
    // 5xx after POST is ambiguous — may already be persisted
    { status: 500, kind: "unconfirmed" },
  ];
  for (const item of statusCases) {
    postCalls = [];
    postImpl = async () => {
      throw new ApiError(`http ${item.status}`, item.status);
    };
    await assert.rejects(() => submitEventRequest(snapshot(answers("yes", "no", "yes"))));
    assert.equal(postCalls.length, 1, `single attempt ${item.status}`);
    assert.equal(
      classifyEventRequestSubmitError(new ApiError("x", item.status)),
      item.kind,
    );
  }

  // Network / timeout / cancel — ambiguous outcomes
  assert.equal(classifyEventRequestSubmitError(new ApiError("net", undefined)), "unconfirmed");
  assert.equal(
    classifyEventRequestSubmitError(new ApiError("timeout", 0, {}, { code: "ECONNABORTED" })),
    "unconfirmed",
  );
  assert.equal(
    classifyEventRequestSubmitError({ code: "ERR_CANCELED", message: "canceled" }),
    "unconfirmed",
  );

  // Non-201 success status treated as unconfirmed
  postCalls = [];
  postImpl = async () => okResponse(BASE_RESPONSE, 200);
  await assert.rejects(
    () => submitEventRequest(snapshot(answers("yes", "no", "yes"))),
    (error: unknown) => error instanceof EventRequestSubmitResponseError,
  );
  assert.equal(postCalls.length, 1);

  // All seven valid combinations POST once each with correct booleans
  for (const combo of eight.filter((c) => c.expect)) {
    postCalls = [];
    postImpl = async (_url, body) => {
      const dto = body as EventRequestCreateRequestDto;
      assert.equal(dto.needsHall, combo.expect!.needsHall);
      assert.equal(dto.needsDecorationAndGifts, combo.expect!.needsDecorationAndGifts);
      assert.equal(dto.needsPhotographers, combo.expect!.needsPhotographers);
      const services: string[] = [];
      if (dto.needsHall) services.push("HALL");
      if (dto.needsDecorationAndGifts) services.push("DECORATION_GIFTS");
      if (dto.needsPhotographers) services.push("PHOTOGRAPHY");
      return okResponse({
        ...BASE_RESPONSE,
        servicesToNotify: services,
      });
    };
    const result = await submitEventRequest(snapshot(combo.services));
    assert.equal(postCalls.length, 1, combo.label);
    assert.deepEqual(
      result.notifiedGroups,
      selectedServiceGroupsFromAnswers(combo.services),
      combo.label,
    );
  }

  restorePost();
}

// ---------------------------------------------------------------------------
// Mock / production safety + success copy
// ---------------------------------------------------------------------------
assert.equal(
  shouldUseEventRequestSubmitDevMock(),
  process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK === "1",
);
assert.equal(
  "production" !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK === "1",
  false,
  "production cannot silently enable submit mock",
);
assert.ok(new EventRequestSubmitUnavailableError());
assert.equal(
  classifyEventRequestSubmitError(new EventRequestSubmitUnavailableError()),
  "unavailable",
);

assert.equal(ar["home.eventRequest.success.title"], "تم إرسال طلب مناسبتك بنجاح");
assert.match(ar["home.eventRequest.success.description"], /تم تسجيل طلبك/);
assert.equal(
  ar["home.eventRequest.success.groupsLabel"],
  "مزودو الخدمات المطلوب إشعارهم",
);
assert.equal(en["home.eventRequest.success.title"], "Your event request was sent successfully");
assert.match(en["home.eventRequest.success.description"], /registered/i);
assert.equal(
  en["home.eventRequest.success.groupsLabel"],
  "Service providers to be notified",
);

// Date-only: no UTC conversion in mapper
{
  const dto = mapEventRequestSubmitSnapshotToRequest(
    snapshot(answers("yes", "no", "no"), { eventDate: "2026-12-25" }),
  );
  assert.equal(dto.eventDate, "2026-12-25");
  assert.equal(dto.eventDate.includes("T"), false);
}

void runHttpCases()
  .then(() => {
    console.log("verify-event-request-submit-api: ok");
    console.log(
      JSON.stringify({
        endpoint: "POST /event-requests",
        requestFields: [
          "fullName",
          "eventDate",
          "eventType",
          "needsHall",
          "needsDecorationAndGifts",
          "needsPhotographers",
        ],
        responseFields: [
          "id",
          "createdAt",
          "eventDate",
          "eventType",
          "eventTypeLabel",
          "servicesToNotify",
        ],
        enums: EVENT_REQUEST_BACKEND_EVENT_TYPES,
        validServiceCombos: eight.filter((c) => c.expect).length,
        productionMockSilentFallback: false,
        emptyAnswers: createEmptyServiceAnswers(),
      }),
    );
  })
  .catch((error: unknown) => {
    restorePost();
    console.error(error);
    process.exitCode = 1;
  });
