/**
 * INT-03 Event Request error-contract verification (controlled fixtures only).
 * Run: npx tsx scripts/verify-event-request-errors.ts
 */
import assert from "node:assert/strict";
import { ApiError } from "../src/lib/api-error";
import {
  classifyEventRequestSubmitError,
  eventRequestSubmitErrorMessageKey,
  mapEventRequestSubmitFieldErrors,
  normalizeEventRequestSubmitError,
  parseRetryAfterSeconds,
} from "../src/lib/event-request-submit-errors";
import { EventRequestSubmitResponseError } from "../src/lib/event-request-submit-map";
import { EventRequestSubmitUnavailableError } from "../src/services/event-request-submit";
import ar from "../src/i18n/messages/ar";
import en from "../src/i18n/messages/en";

let passed = 0;
function check(label: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok  ${label}`);
}

console.log("verify-event-request-errors");

// --- Field mapping (FluentValidation PascalCase + camelCase + root) ---
check("maps FullName/EventDate/EventType/Needs* PascalCase", () => {
  const { mapped, hasUnmappedValidationKeys } = mapEventRequestSubmitFieldErrors({
    FullName: ["الاسم مطلوب."],
    EventDate: ["تاريخ المناسبة لا يمكن أن يكون في الماضي."],
    EventType: ["Invalid"],
    NeedsHall: ["x"],
    NeedsDecorationAndGifts: ["y"],
    NeedsPhotographers: ["z"],
  });
  assert.equal(hasUnmappedValidationKeys, false);
  assert.equal(mapped.fullName, "home.eventRequest.submit.errors.fields.fullName");
  assert.equal(mapped.eventDate, "home.eventRequest.submit.errors.fields.eventDate");
  assert.equal(mapped.eventTypeId, "home.eventRequest.submit.errors.fields.eventTypeId");
  assert.equal(mapped.hall, "home.eventRequest.submit.errors.fields.hall");
  assert.equal(
    mapped.decoration_gifts,
    "home.eventRequest.submit.errors.fields.decoration_gifts",
  );
  assert.equal(mapped.photography, "home.eventRequest.submit.errors.fields.photography");
});

check("maps camelCase variants", () => {
  const { mapped } = mapEventRequestSubmitFieldErrors({
    fullName: ["a"],
    eventDate: ["b"],
    needsHall: ["c"],
  });
  assert.ok(mapped.fullName && mapped.eventDate && mapped.hall);
});

check("maps empty PropertyName root rule to services", () => {
  const { mapped } = mapEventRequestSubmitFieldErrors({
    "": ["اختر خدمة واحدة على الأقل."],
  });
  assert.equal(mapped.services, "home.eventRequest.submit.errors.fields.services");
});

check("unknown validation keys are not silent", () => {
  const { mapped, hasUnmappedValidationKeys } = mapEventRequestSubmitFieldErrors({
    FullName: ["ok"],
    MysteryField: ["nope"],
    "<script>": ["xss"],
  });
  assert.equal(hasUnmappedValidationKeys, true);
  assert.equal(mapped.fullName, "home.eventRequest.submit.errors.fields.fullName");
  assert.equal(mapped.services, undefined);
});

check("empty validation dictionary stays empty", () => {
  const { mapped, hasUnmappedValidationKeys } = mapEventRequestSubmitFieldErrors({});
  assert.deepEqual(mapped, {});
  assert.equal(hasUnmappedValidationKeys, false);
});

check("malformed field error values are ignored safely", () => {
  const { mapped } = mapEventRequestSubmitFieldErrors({
    FullName: [123 as unknown as string, "  ", "valid"],
  });
  // parseApiFieldErrors would filter non-strings; our mapper only checks string messages
  assert.equal(mapped.fullName, "home.eventRequest.submit.errors.fields.fullName");
});

check("multiple field errors preserved without overwrite", () => {
  const { mapped } = mapEventRequestSubmitFieldErrors({
    FullName: ["a", "b"],
    EventDate: ["c"],
  });
  assert.ok(mapped.fullName);
  assert.ok(mapped.eventDate);
});

// --- Classify / normalize matrix ---
check("401 unauthorized", () => {
  const p = normalizeEventRequestSubmitError(new ApiError("x", 401, {}, { code: "Unauthorized" }));
  assert.equal(p.kind, "unauthorized");
  assert.equal(p.showFormLevelMessage, true);
});

check("403 forbidden", () => {
  assert.equal(
    classifyEventRequestSubmitError(new ApiError("x", 403, {}, { code: "Forbidden" })),
    "forbidden",
  );
});

check("409 Conflict → duplicate", () => {
  const p = normalizeEventRequestSubmitError(
    new ApiError("تم إرسال طلب مطابق مؤخراً.", 409, {}, { code: "Conflict", detail: "تم إرسال طلب مطابق مؤخراً." }),
  );
  assert.equal(p.kind, "duplicate");
  assert.equal(p.messageKey, "home.eventRequest.submit.errors.duplicate");
  // Never surface raw Arabic backend detail as presentation text key
  assert.equal(p.showFormLevelMessage, true);
});

check("429 rate limit without Retry-After", () => {
  const p = normalizeEventRequestSubmitError(
    new ApiError("Too many requests", 429, {}, { code: "TooManyRequests" }),
  );
  assert.equal(p.kind, "rate_limit");
  assert.equal(p.retryAfterSeconds, null);
});

check("400 with fields shows field errors; form-level only if unmapped", () => {
  const p = normalizeEventRequestSubmitError(
    new ApiError("Validation failed", 400, {
      FullName: ["الاسم مطلوب."],
      EventDate: ["تاريخ"],
    }),
  );
  assert.equal(p.kind, "validation");
  assert.equal(p.showFormLevelMessage, false);
  assert.ok(p.fieldErrors.fullName);
  assert.ok(p.fieldErrors.eventDate);
});

check("400 with only unknown keys shows form-level message", () => {
  const p = normalizeEventRequestSubmitError(
    new ApiError("Validation failed", 400, { Weird: ["x"] }),
  );
  assert.equal(p.kind, "validation");
  assert.equal(p.hasUnmappedValidationKeys, true);
  assert.equal(p.showFormLevelMessage, true);
});

check("400 general without fields", () => {
  const p = normalizeEventRequestSubmitError(new ApiError("bad", 400));
  assert.equal(p.kind, "validation");
  assert.equal(p.showFormLevelMessage, true);
});

for (const status of [500, 502, 503, 504]) {
  check(`${status} → unconfirmed (ambiguous persistence)`, () => {
    assert.equal(classifyEventRequestSubmitError(new ApiError("x", status)), "unconfirmed");
  });
}

check("network / timeout / cancel / malformed 201 → unconfirmed", () => {
  assert.equal(classifyEventRequestSubmitError(new ApiError("net", undefined)), "unconfirmed");
  assert.equal(
    classifyEventRequestSubmitError(new ApiError("t", 0, {}, { code: "ECONNABORTED" })),
    "unconfirmed",
  );
  assert.equal(
    classifyEventRequestSubmitError({ code: "ERR_CANCELED", name: "CanceledError" }),
    "unconfirmed",
  );
  assert.equal(
    classifyEventRequestSubmitError(new EventRequestSubmitResponseError()),
    "unconfirmed",
  );
});

check("unexpected status 418 → unknown", () => {
  assert.equal(classifyEventRequestSubmitError(new ApiError("teapot", 418)), "unknown");
});

check("unavailable retained", () => {
  assert.equal(
    classifyEventRequestSubmitError(new EventRequestSubmitUnavailableError()),
    "unavailable",
  );
});

// --- Retry-After parser (no backend emission; parser readiness only) ---
check("parseRetryAfterSeconds handles valid / invalid / absurd", () => {
  assert.equal(parseRetryAfterSeconds("120"), 120);
  assert.equal(parseRetryAfterSeconds(30), 30);
  assert.equal(parseRetryAfterSeconds("0"), null);
  assert.equal(parseRetryAfterSeconds("-5"), null);
  assert.equal(parseRetryAfterSeconds("999999"), null);
  assert.equal(parseRetryAfterSeconds("not-a-date"), null);
  assert.equal(parseRetryAfterSeconds(""), null);
  assert.equal(parseRetryAfterSeconds(null), null);
  const future = new Date(Date.now() + 45_000).toUTCString();
  const parsed = parseRetryAfterSeconds(future);
  assert.ok(parsed !== null && parsed > 0 && parsed <= 60);
  const past = new Date(Date.now() - 5_000).toUTCString();
  assert.equal(parseRetryAfterSeconds(past), null);
});

check("429 body retryAfter only when present and valid", () => {
  const p = normalizeEventRequestSubmitError(
    new ApiError("Too many requests", 429, {}, {
      code: "TooManyRequests",
      details: { retryAfter: "90" },
    }),
  );
  assert.equal(p.retryAfterSeconds, 90);
});

// --- Localization (suggested INT-03 wording) ---
check("Arabic / English error copy present", () => {
  assert.match(ar["home.eventRequest.submit.errors.duplicate"], /طلب مشابه/);
  assert.match(en["home.eventRequest.submit.errors.duplicate"], /similar request/i);
  assert.match(ar["home.eventRequest.submit.errors.rateLimit"], /تجاوزت الحد/);
  assert.match(en["home.eventRequest.submit.errors.rateLimit"], /exceeded/i);
  assert.match(ar["home.eventRequest.submit.errors.unconfirmed"], /تعذر التأكد/);
  assert.match(en["home.eventRequest.submit.errors.unconfirmed"], /could not confirm/i);
  assert.ok(ar["home.eventRequest.submit.errors.fields.fullName"]);
  assert.ok(en["home.eventRequest.submit.errors.fields.services"]);
  assert.equal(
    eventRequestSubmitErrorMessageKey("conflict"),
    "home.eventRequest.submit.errors.conflict",
  );
});

// --- Security: presentation never carries raw HTML / scripts ---
check("normalize never returns backend HTML in fieldErrors values", () => {
  const p = normalizeEventRequestSubmitError(
    new ApiError("<html>fail</html>", 400, {
      FullName: ["<script>alert(1)</script>", "الاسم مطلوب."],
    }, { detail: "<b>stack</b>" }),
  );
  assert.equal(p.fieldErrors.fullName, "home.eventRequest.submit.errors.fields.fullName");
  assert.equal(p.messageKey.startsWith("home.eventRequest."), true);
});

console.log(`verify-event-request-errors: ok (${passed} checks)`);
console.log(
  JSON.stringify({
    retryAfterSupportedByBackend: false,
    duplicateWindowMinutesDefault: 15,
    maxPerHourDefault: 5,
    validationSource: "ValidateActionFilter ValidationProblemDetails",
    checks: passed,
  }),
);
