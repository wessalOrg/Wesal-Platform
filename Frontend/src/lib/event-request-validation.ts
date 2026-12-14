import {
  EVENT_REQUEST_SERVICE_KEYS,
  type EventRequestEventType,
  type EventRequestFieldErrors,
  type EventRequestFormValues,
  type EventRequestServiceAnswers,
  type EventRequestServiceQuestion,
  type EventRequestServiceQuestionKey,
  type EventRequestValidationResult,
} from "@/types/event-request";

/** Local calendar `YYYY-MM-DD` without UTC shifting. */
export function toLocalIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function todayLocalIsoDate(): string {
  return toLocalIsoDate(new Date());
}

export function parseLocalIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Formats a calendar `YYYY-MM-DD` for Event Request surfaces without timezone day-shift.
 * Returns null for missing/invalid values (never "Invalid Date").
 */
export function formatEventRequestDateOnly(
  value: unknown,
  lang: "ar" | "en" = "ar",
): string | null {
  if (typeof value !== "string") return null;
  const date = parseLocalIsoDate(value.trim());
  if (!date) return null;
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  if (lang === "en") {
    return `${month}/${day}/${year}`;
  }
  return `${day} / ${month} / ${year}`;
}

function isBeforeLocalDay(date: Date, boundary: Date): boolean {
  return (
    date.getFullYear() < boundary.getFullYear() ||
    (date.getFullYear() === boundary.getFullYear() &&
      date.getMonth() < boundary.getMonth()) ||
    (date.getFullYear() === boundary.getFullYear() &&
      date.getMonth() === boundary.getMonth() &&
      date.getDate() < boundary.getDate())
  );
}

/**
 * Returns the three service questions when the selected event type carries a
 * complete, non-empty question set. Otherwise null (do not fabricate wording).
 */
export function resolveEventRequestQuestions(
  eventType: EventRequestEventType | null | undefined,
): EventRequestServiceQuestion[] | null {
  if (!eventType || !Array.isArray(eventType.questions)) return null;
  const byKey = new Map<EventRequestServiceQuestionKey, EventRequestServiceQuestion>();
  for (const question of eventType.questions) {
    if (!question || typeof question.key !== "string") continue;
    if (!EVENT_REQUEST_SERVICE_KEYS.includes(question.key as EventRequestServiceQuestionKey)) {
      continue;
    }
    const label = typeof question.label === "string" ? question.label.trim() : "";
    if (!label) continue;
    byKey.set(question.key, { key: question.key, label });
  }
  if (byKey.size !== EVENT_REQUEST_SERVICE_KEYS.length) return null;
  return EVENT_REQUEST_SERVICE_KEYS.map((key) => byKey.get(key)!);
}

export function validateEventRequestCoreFields(
  values: Pick<EventRequestFormValues, "fullName" | "eventDate" | "eventTypeId">,
  availableEventTypeIds: ReadonlySet<string>,
  today: Date = new Date(),
): EventRequestFieldErrors {
  const errors: EventRequestFieldErrors = {};

  if (!values.fullName.trim()) {
    errors.fullName = "home.eventRequest.errors.fullNameRequired";
  }

  if (!values.eventDate.trim()) {
    errors.eventDate = "home.eventRequest.errors.eventDateRequired";
  } else {
    const parsed = parseLocalIsoDate(values.eventDate);
    if (!parsed) {
      errors.eventDate = "home.eventRequest.errors.eventDateInvalid";
    } else if (isBeforeLocalDay(parsed, today)) {
      errors.eventDate = "home.eventRequest.errors.eventDatePast";
    }
  }

  if (!values.eventTypeId) {
    errors.eventTypeId = "home.eventRequest.errors.eventTypeRequired";
  } else if (
    availableEventTypeIds.size > 0 &&
    !availableEventTypeIds.has(values.eventTypeId)
  ) {
    errors.eventTypeId = "home.eventRequest.errors.eventTypeUnavailable";
  }

  return errors;
}

/**
 * Service-answer rules (independent of core fields):
 * - every question must be explicitly yes or no
 * - at least one yes
 */
export function validateEventRequestServices(
  answers: EventRequestServiceAnswers,
  questions: EventRequestServiceQuestion[] | null,
): string | null {
  if (!questions) {
    return "home.eventRequest.errors.questionsUnavailable";
  }

  const unanswered = EVENT_REQUEST_SERVICE_KEYS.some(
    (key) => answers[key] === "unanswered",
  );
  if (unanswered) {
    return "home.eventRequest.errors.servicesIncomplete";
  }

  const hasYes = EVENT_REQUEST_SERVICE_KEYS.some((key) => answers[key] === "yes");
  if (!hasYes) {
    return "home.eventRequest.errors.servicesAtLeastOne";
  }

  return null;
}

/**
 * Full Task 2 + Task 3 validation with derived readiness for Task 4.
 */
export function validateEventRequestForm(
  values: EventRequestFormValues,
  availableEventTypeIds: ReadonlySet<string>,
  questions: EventRequestServiceQuestion[] | null,
  today: Date = new Date(),
): EventRequestValidationResult {
  const fieldErrors = validateEventRequestCoreFields(
    values,
    availableEventTypeIds,
    today,
  );

  const eventTypeOk = Boolean(values.eventTypeId) && !fieldErrors.eventTypeId;
  const servicesError = eventTypeOk
    ? validateEventRequestServices(values.services, questions)
    : null;

  const isReady =
    Object.keys(fieldErrors).length === 0 &&
    eventTypeOk &&
    servicesError === null;

  return {
    fieldErrors,
    servicesError,
    isReady,
  };
}

/** Back-compat helper used by older Task 2 call sites / scripts. */
export function validateEventRequestFormFields(
  values: Pick<EventRequestFormValues, "fullName" | "eventDate" | "eventTypeId">,
  availableEventTypeIds: ReadonlySet<string>,
  today: Date = new Date(),
): EventRequestFieldErrors {
  return validateEventRequestCoreFields(values, availableEventTypeIds, today);
}

export function countServiceAnswerCombos(): {
  totalTriState: number;
  completeAnswerCombos: number;
  validServiceCombos: number;
} {
  // 3^3 = 27 unanswered/yes/no; 2^3 = 8 complete; 7 valid (exclude all-no).
  return { totalTriState: 27, completeAnswerCombos: 8, validServiceCombos: 7 };
}
