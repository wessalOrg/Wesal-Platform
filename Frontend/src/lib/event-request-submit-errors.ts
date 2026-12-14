import { ApiError } from "@/lib/api-error";
import {
  EventRequestSubmitPayloadError,
  EventRequestSubmitResponseError,
} from "@/lib/event-request-submit-map";
import type {
  EventRequestFieldKey,
  EventRequestServiceQuestionKey,
  EventRequestSubmitErrorKind,
} from "@/types/event-request";

/**
 * Confirmed backend error contracts (source evidence):
 *
 * ValidateActionFilter.cs — FluentValidation failures before action:
 *   HTTP 400 + ValidationProblemDetails { title: "Validation failed", status: 400, errors: { [PropertyName]: string[] } }
 *   Property names: FullName, EventDate, EventType, NeedsHall, NeedsDecorationAndGifts, NeedsPhotographers
 *   Root RuleFor(x => x) uses empty PropertyName → services group
 *
 * GlobalExceptionHandlingMiddleware.cs:
 *   401 UnauthorizedException → ProblemDetails code "Unauthorized" (no Detail)
 *   403 ForbiddenException → code "Forbidden" + Detail = exception.Message
 *   409 ConflictException → code "Conflict" + Detail = exception.Message
 *     EventRequestService CreateAsync only throws Conflict for duplicate window
 *   429 TooManyRequestsException → code "TooManyRequests", Title "Too many requests"
 *     Detail is NOT assigned for TooManyRequests (middleware allow-list omits it)
 *     No Retry-After header is written anywhere for this path
 *   400 Wesal ValidationException → ValidationProblemDetails + code "ValidationError"
 *   5xx / OperationCanceled → ProblemDetails (no field errors)
 *
 * EventRequestOptions: MaxPerHour default 5, DuplicateWindowMinutes default 15 (configurable; not a FE hard rule).
 */

export type EventRequestSubmitFieldTarget =
  | EventRequestFieldKey
  | EventRequestServiceQuestionKey
  | "services";

export type EventRequestSubmitFieldErrorMap = Partial<
  Record<EventRequestSubmitFieldTarget, string>
>;

export type EventRequestSubmitErrorPresentation = {
  kind: EventRequestSubmitErrorKind;
  /** i18n message key for the form-level alert (when shown). */
  messageKey: string;
  /** i18n keys per control — never raw backend / HTML payloads. */
  fieldErrors: EventRequestSubmitFieldErrorMap;
  /** True when ValidationProblemDetails contained keys we could not map. */
  hasUnmappedValidationKeys: boolean;
  /**
   * Confirmed Retry-After seconds when a reliable header/body value exists.
   * Backend Event Request path currently does not emit Retry-After — remains null.
   */
  retryAfterSeconds: number | null;
  /** Show form-level alert even when field errors exist (unmapped keys / general 400). */
  showFormLevelMessage: boolean;
};

const FIELD_I18N: Record<EventRequestSubmitFieldTarget, string> = {
  fullName: "home.eventRequest.submit.errors.fields.fullName",
  eventDate: "home.eventRequest.submit.errors.fields.eventDate",
  eventTypeId: "home.eventRequest.submit.errors.fields.eventTypeId",
  hall: "home.eventRequest.submit.errors.fields.hall",
  decoration_gifts: "home.eventRequest.submit.errors.fields.decoration_gifts",
  photography: "home.eventRequest.submit.errors.fields.photography",
  services: "home.eventRequest.submit.errors.fields.services",
};

/** Normalize ValidationProblemDetails / FluentValidation property names. */
const FIELD_ALIASES: Record<string, EventRequestSubmitFieldTarget> = {
  fullname: "fullName",
  name: "fullName",
  seekerfullname: "fullName",
  eventdate: "eventDate",
  date: "eventDate",
  eventtypeid: "eventTypeId",
  eventtype: "eventTypeId",
  hall: "hall",
  needshall: "hall",
  decoration_gifts: "decoration_gifts",
  decorationgifts: "decoration_gifts",
  needsdecoration: "decoration_gifts",
  needsdecorationandgifts: "decoration_gifts",
  photography: "photography",
  needsphotography: "photography",
  needsphotographers: "photography",
  services: "services",
  // Root FluentValidation RuleFor(x => x) / empty PropertyName
  "": "services",
  request: "services",
  eventrequestcreaterequest: "services",
};

function isCanceledError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  if (code === "ERR_CANCELED") return true;
  const name = (error as { name?: unknown }).name;
  return name === "CanceledError" || name === "AbortError";
}

function normalizeAliasKey(rawKey: string): string {
  return rawKey.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
}

/**
 * Maps confirmed backend validation keys onto FE controls.
 * Unknown keys are reported via hasUnmappedValidationKeys — never dropped silently.
 */
export function mapEventRequestSubmitFieldErrors(
  fieldErrors: Record<string, string[]>,
): {
  mapped: EventRequestSubmitFieldErrorMap;
  hasUnmappedValidationKeys: boolean;
} {
  const mapped: EventRequestSubmitFieldErrorMap = {};
  let hasUnmappedValidationKeys = false;

  for (const [rawKey, messages] of Object.entries(fieldErrors)) {
    const hasMessage = messages.some(
      (item) => typeof item === "string" && item.trim().length > 0,
    );
    if (!hasMessage) continue;

    const alias =
      rawKey.trim() === ""
        ? FIELD_ALIASES[""]
        : FIELD_ALIASES[normalizeAliasKey(rawKey)];

    if (!alias) {
      hasUnmappedValidationKeys = true;
      continue;
    }
    if (mapped[alias]) continue;
    mapped[alias] = FIELD_I18N[alias];
  }

  return { mapped, hasUnmappedValidationKeys };
}

/**
 * Safely parse Retry-After when present (seconds or HTTP-date).
 * Returns null for missing / invalid / negative / absurd values.
 * Event Request middleware currently never sets this header.
 */
export function parseRetryAfterSeconds(
  value: unknown,
  nowMs: number = Date.now(),
): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const seconds = Math.floor(value);
    if (seconds <= 0 || seconds > 24 * 60 * 60) return null;
    return seconds;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    if (seconds <= 0 || seconds > 24 * 60 * 60) return null;
    return seconds;
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isFinite(dateMs)) return null;
  const seconds = Math.ceil((dateMs - nowMs) / 1000);
  if (seconds <= 0 || seconds > 24 * 60 * 60) return null;
  return seconds;
}

function readRetryAfterFromApiError(error: ApiError): number | null {
  const details = error.details;
  if (!details || typeof details !== "object") return null;
  const root = details as Record<string, unknown>;
  // Speculative body fields are not confirmed for Event Request — only read if present.
  if ("retryAfter" in root) return parseRetryAfterSeconds(root.retryAfter);
  if ("RetryAfter" in root) return parseRetryAfterSeconds(root.RetryAfter);
  return null;
}

function isUnavailableSubmitError(error: unknown): boolean {
  return (
    !!error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: unknown }).code === "EVENT_REQUEST_SUBMIT_UNAVAILABLE"
  );
}

export function classifyEventRequestSubmitError(
  error: unknown,
): EventRequestSubmitErrorKind {
  if (isUnavailableSubmitError(error)) return "unavailable";
  if (error instanceof EventRequestSubmitPayloadError) return "validation";
  if (error instanceof EventRequestSubmitResponseError) return "unconfirmed";
  if (isCanceledError(error)) return "unconfirmed";
  if (error instanceof ApiError) {
    if (error.status === 401) return "unauthorized";
    if (error.status === 403) return "forbidden";
    if (error.status === 429) return "rate_limit";
    if (error.status === 409) {
      // Event Request Create uses Conflict only for duplicate window (source-confirmed).
      return error.code === "Conflict" || !error.code ? "duplicate" : "conflict";
    }
    if (error.status === undefined || error.status === 0) {
      // Ambiguous: request may already have been created.
      return "unconfirmed";
    }
    if (error.status >= 500) {
      // Server error after POST is not proof of non-persistence.
      return "unconfirmed";
    }
    if (Object.keys(error.fieldErrors).length > 0) return "validation";
    if (error.status === 400) return "validation";
    if (error.status === 422) return "validation";
  }
  return "unknown";
}

export function eventRequestSubmitErrorMessageKey(
  kind: EventRequestSubmitErrorKind,
): string {
  switch (kind) {
    case "unavailable":
      return "home.eventRequest.submit.errors.unavailable";
    case "network":
      return "home.eventRequest.submit.errors.network";
    case "unconfirmed":
      return "home.eventRequest.submit.errors.unconfirmed";
    case "unauthorized":
      return "home.eventRequest.submit.errors.unauthorized";
    case "forbidden":
      return "home.eventRequest.submit.errors.forbidden";
    case "rate_limit":
      return "home.eventRequest.submit.errors.rateLimit";
    case "duplicate":
      return "home.eventRequest.submit.errors.duplicate";
    case "conflict":
      return "home.eventRequest.submit.errors.conflict";
    case "validation":
      return "home.eventRequest.submit.errors.validation";
    case "server":
      return "home.eventRequest.submit.errors.server";
    default:
      return "home.eventRequest.submit.errors.unknown";
  }
}

/**
 * Transport → presentation boundary for Event Request submission errors.
 * Never surfaces raw exceptions, HTML, or untrusted backend strings in the UI model.
 */
export function normalizeEventRequestSubmitError(
  error: unknown,
): EventRequestSubmitErrorPresentation {
  const kind = classifyEventRequestSubmitError(error);
  const messageKey = eventRequestSubmitErrorMessageKey(kind);

  if (!(error instanceof ApiError)) {
    return {
      kind,
      messageKey,
      fieldErrors: {},
      hasUnmappedValidationKeys: false,
      retryAfterSeconds: null,
      showFormLevelMessage: true,
    };
  }

  const { mapped, hasUnmappedValidationKeys } = mapEventRequestSubmitFieldErrors(
    error.fieldErrors,
  );
  const hasFields = Object.keys(mapped).length > 0;
  const retryAfterSeconds =
    kind === "rate_limit" ? readRetryAfterFromApiError(error) : null;

  return {
    kind,
    messageKey,
    fieldErrors: mapped,
    hasUnmappedValidationKeys,
    retryAfterSeconds,
    showFormLevelMessage:
      kind !== "validation" || !hasFields || hasUnmappedValidationKeys,
  };
}
