import type {
  EventRequestConfig,
  EventRequestEventType,
  EventRequestIconKey,
} from "@/types/event-request";

/**
 * Confirmed backend EventType enum string values (JsonStringEnumConverter).
 * Source: Backend/src/Wesal.Domain/Enums/EventType.cs
 */
export const EVENT_REQUEST_BACKEND_EVENT_TYPES = [
  "GRADUATION",
  "WEDDING",
  "NEWBORN",
  "WORKSHOP",
  "IMPORTANT_EVENT",
  "YOUTH_PARTY",
] as const;

export type EventRequestBackendEventType =
  (typeof EVENT_REQUEST_BACKEND_EVENT_TYPES)[number];

/** Backend EventTypeConfiguration DTO (camelCase JSON from ASP.NET). */
export type EventRequestBackendTypeConfigurationDto = {
  value: unknown;
  label: unknown;
  hallQuestion: unknown;
  /** Live API: DecorationAndGiftsQuestion → decorationAndGiftsQuestion */
  decorationAndGiftsQuestion?: unknown;
  /** Legacy/test alias kept so intercepted fixtures still map. */
  decorationsAndGiftsQuestion?: unknown;
  photographersQuestion: unknown;
};

const ICON_BY_BACKEND_VALUE: Record<
  EventRequestBackendEventType,
  EventRequestIconKey
> = {
  GRADUATION: "graduation",
  WEDDING: "wedding",
  NEWBORN: "newborn",
  WORKSHOP: "workshop",
  IMPORTANT_EVENT: "important",
  YOUTH_PARTY: "youth",
};

export class EventRequestConfigMalformedError extends Error {
  readonly code = "EVENT_REQUEST_CONFIG_MALFORMED" as const;

  constructor(message = "Event request configuration response is invalid.") {
    super(message);
    this.name = "EventRequestConfigMalformedError";
  }
}

function asNonEmptyText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

export function isEventRequestBackendEventType(
  value: unknown,
): value is EventRequestBackendEventType {
  return (
    typeof value === "string" &&
    (EVENT_REQUEST_BACKEND_EVENT_TYPES as readonly string[]).includes(value)
  );
}

export function eventRequestIconKeyForBackendValue(
  value: EventRequestBackendEventType,
): EventRequestIconKey {
  return ICON_BY_BACKEND_VALUE[value];
}

function mapOneType(
  raw: unknown,
  seen: Set<string>,
): EventRequestEventType | "duplicate" | "unsupported" | "invalid" {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "invalid";
  const dto = raw as EventRequestBackendTypeConfigurationDto;

  if (!isEventRequestBackendEventType(dto.value)) {
    // Unsupported identifier — omit from selectable options.
    return typeof dto.value === "string" ? "unsupported" : "invalid";
  }

  if (seen.has(dto.value)) return "duplicate";

  const label = asNonEmptyText(dto.label);
  const hallQuestion = asNonEmptyText(dto.hallQuestion);
  const decorationQuestion =
    asNonEmptyText(dto.decorationAndGiftsQuestion) ??
    asNonEmptyText(dto.decorationsAndGiftsQuestion);
  const photographyQuestion = asNonEmptyText(dto.photographersQuestion);
  if (!label || !hallQuestion || !decorationQuestion || !photographyQuestion) {
    return "invalid";
  }

  seen.add(dto.value);
  return {
    id: dto.value,
    iconKey: eventRequestIconKeyForBackendValue(dto.value),
    label,
    questions: [
      { key: "hall", label: hallQuestion },
      { key: "decoration_gifts", label: decorationQuestion },
      { key: "photography", label: photographyQuestion },
    ],
  };
}

/**
 * Maps and validates an untrusted configuration API payload into the FE model.
 * - Genuine empty array → empty config (caller may show empty state).
 * - Malformed / incomplete / duplicate / wrong types → throws malformed.
 * - Unsupported identifiers are skipped; remaining must still be the full supported set.
 */
export function mapEventRequestConfigurationResponse(
  payload: unknown,
): EventRequestConfig {
  if (!Array.isArray(payload)) {
    throw new EventRequestConfigMalformedError(
      "Configuration response must be an array.",
    );
  }

  if (payload.length === 0) {
    return { eventTypes: [] };
  }

  const eventTypes: EventRequestEventType[] = [];
  const seen = new Set<string>();
  let hadInvalid = false;
  let hadDuplicate = false;

  for (const item of payload) {
    const mapped = mapOneType(item, seen);
    if (mapped === "invalid") {
      hadInvalid = true;
      continue;
    }
    if (mapped === "duplicate") {
      hadDuplicate = true;
      continue;
    }
    if (mapped === "unsupported") continue;
    eventTypes.push(mapped);
  }

  if (hadDuplicate || hadInvalid) {
    throw new EventRequestConfigMalformedError(
      "Configuration response contains invalid or duplicate event types.",
    );
  }

  if (eventTypes.length === 0) {
    throw new EventRequestConfigMalformedError(
      "Configuration response contained no supported event types.",
    );
  }

  // Requirements require the six confirmed types; partial sets are incomplete.
  const ids = new Set(eventTypes.map((type) => type.id));
  const missing = EVENT_REQUEST_BACKEND_EVENT_TYPES.filter((id) => !ids.has(id));
  if (missing.length > 0) {
    throw new EventRequestConfigMalformedError(
      "Configuration response is missing required event types.",
    );
  }

  // Stable order matching backend Configuration array / enum order.
  eventTypes.sort(
    (a, b) =>
      EVENT_REQUEST_BACKEND_EVENT_TYPES.indexOf(
        a.id as EventRequestBackendEventType,
      ) -
      EVENT_REQUEST_BACKEND_EVENT_TYPES.indexOf(
        b.id as EventRequestBackendEventType,
      ),
  );

  return { eventTypes };
}
