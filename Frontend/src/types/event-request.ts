/**
 * Frontend types for the Event Request landing form (Tasks 2–3).
 *
 * Configuration shape is a provisional contract pending a confirmed
 * backend OpenAPI / DTO. Do not invent API paths against these types.
 */

export type EventRequestIconKey =
  | "graduation"
  | "wedding"
  | "newborn"
  | "workshop"
  | "important"
  | "youth";

/** Stable service identifiers used in form state (not translated labels). */
export type EventRequestServiceQuestionKey =
  | "hall"
  | "decoration_gifts"
  | "photography";

export const EVENT_REQUEST_SERVICE_KEYS = [
  "hall",
  "decoration_gifts",
  "photography",
] as const satisfies ReadonlyArray<EventRequestServiceQuestionKey>;

/** Three-way answer state — unanswered must not collapse into No. */
export type EventRequestServiceAnswer = "unanswered" | "yes" | "no";

export type EventRequestServiceAnswers = Record<
  EventRequestServiceQuestionKey,
  EventRequestServiceAnswer
>;

export type EventRequestServiceQuestion = {
  key: EventRequestServiceQuestionKey;
  /** Backend-provided localized wording when the config contract is confirmed. */
  label: string;
};

export type EventRequestEventType = {
  id: string;
  iconKey: EventRequestIconKey;
  /** Backend-provided localized event-type label. */
  label: string;
  /** Question wording for Task 3. */
  questions: EventRequestServiceQuestion[];
};

export type EventRequestConfig = {
  eventTypes: EventRequestEventType[];
};

export type EventRequestFormValues = {
  fullName: string;
  /** Local calendar date as `YYYY-MM-DD` (no UTC conversion). */
  eventDate: string;
  eventTypeId: string | null;
  /** Preserved across event-type changes; keyed by service id, not labels. */
  services: EventRequestServiceAnswers;
};

export type EventRequestFieldKey = "fullName" | "eventDate" | "eventTypeId";

export type EventRequestFieldErrors = Partial<
  Record<EventRequestFieldKey, string>
>;

export type EventRequestValidationResult = {
  fieldErrors: EventRequestFieldErrors;
  /** i18n key for the services group, when invalid. */
  servicesError: string | null;
  /** True only when core fields, question config, and service rules all pass. */
  isReady: boolean;
};

export function createEmptyServiceAnswers(): EventRequestServiceAnswers {
  return {
    hall: "unanswered",
    decoration_gifts: "unanswered",
    photography: "unanswered",
  };
}

/** Immutable payload captured at submit time (Task 4). */
export type EventRequestSubmitSnapshot = {
  fullName: string;
  eventDate: string;
  eventTypeId: string;
  eventTypeLabel: string;
  services: EventRequestServiceAnswers;
};

/**
 * Confirmed success model after POST /event-requests (HTTP 201).
 * `notifiedGroups` maps ServicesToNotify intended categories — not delivery receipts.
 */
export type EventRequestSubmitResult = {
  id: string;
  createdAt?: string;
  eventTypeLabel?: string;
  notifiedGroups: EventRequestServiceQuestionKey[];
};

export type EventRequestSubmitStatus =
  | "idle"
  | "submitting"
  | "success"
  | "error";

export type EventRequestSubmitErrorKind =
  | "unavailable"
  | "network"
  | "unconfirmed"
  | "unauthorized"
  | "forbidden"
  | "rate_limit"
  | "duplicate"
  | "conflict"
  | "validation"
  | "server"
  | "unknown";

export function selectedServiceGroupsFromAnswers(
  services: EventRequestServiceAnswers,
): EventRequestServiceQuestionKey[] {
  return EVENT_REQUEST_SERVICE_KEYS.filter((key) => services[key] === "yes");
}
