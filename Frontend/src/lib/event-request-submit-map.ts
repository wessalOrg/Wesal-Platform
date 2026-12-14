import {
  EVENT_REQUEST_BACKEND_EVENT_TYPES,
  isEventRequestBackendEventType,
  type EventRequestBackendEventType,
} from "@/lib/event-request-config-map";
import { parseLocalIsoDate } from "@/lib/event-request-validation";
import {
  EVENT_REQUEST_SERVICE_KEYS,
  selectedServiceGroupsFromAnswers,
  type EventRequestServiceQuestionKey,
  type EventRequestSubmitResult,
  type EventRequestSubmitSnapshot,
} from "@/types/event-request";

/**
 * Confirmed backend create request (camelCase JSON).
 * Source: EventRequestCreateRequest — NeedsDecorationAndGifts (singular Decoration).
 */
export type EventRequestCreateRequestDto = {
  fullName: string;
  eventDate: string;
  eventType: EventRequestBackendEventType;
  needsHall: boolean;
  needsDecorationAndGifts: boolean;
  needsPhotographers: boolean;
};

/** Confirmed backend create response (camelCase JSON). */
export type EventRequestCreateResponseDto = {
  id: unknown;
  createdAt: unknown;
  eventDate: unknown;
  eventType: unknown;
  eventTypeLabel: unknown;
  servicesToNotify: unknown;
};

const BACKEND_SERVICE_TO_FE: Record<string, EventRequestServiceQuestionKey> = {
  HALL: "hall",
  DECORATION_GIFTS: "decoration_gifts",
  PHOTOGRAPHY: "photography",
};

export class EventRequestSubmitPayloadError extends Error {
  readonly code = "EVENT_REQUEST_SUBMIT_PAYLOAD_INVALID" as const;

  constructor(message = "Event request submission snapshot is invalid.") {
    super(message);
    this.name = "EventRequestSubmitPayloadError";
  }
}

export class EventRequestSubmitResponseError extends Error {
  readonly code = "EVENT_REQUEST_SUBMIT_RESPONSE_INVALID" as const;

  constructor(message = "Event request submission response is invalid.") {
    super(message);
    this.name = "EventRequestSubmitResponseError";
  }
}

function asNonEmptyText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

/**
 * Maps an immutable frontend snapshot to the exact backend create DTO.
 * Rejects unanswered services and unsupported event-type identifiers.
 */
export function mapEventRequestSubmitSnapshotToRequest(
  snapshot: EventRequestSubmitSnapshot,
): EventRequestCreateRequestDto {
  const fullName = snapshot.fullName.trim();
  if (!fullName) {
    throw new EventRequestSubmitPayloadError("Full name is required.");
  }
  if (!parseLocalIsoDate(snapshot.eventDate)) {
    throw new EventRequestSubmitPayloadError("Event date is invalid.");
  }
  if (!isEventRequestBackendEventType(snapshot.eventTypeId)) {
    throw new EventRequestSubmitPayloadError("Event type is unsupported.");
  }

  const { hall, decoration_gifts, photography } = snapshot.services;
  if (
    hall === "unanswered" ||
    decoration_gifts === "unanswered" ||
    photography === "unanswered"
  ) {
    throw new EventRequestSubmitPayloadError("Service answers are incomplete.");
  }
  if (hall === "no" && decoration_gifts === "no" && photography === "no") {
    throw new EventRequestSubmitPayloadError("At least one service is required.");
  }

  return {
    fullName,
    eventDate: snapshot.eventDate,
    eventType: snapshot.eventTypeId,
    needsHall: hall === "yes",
    needsDecorationAndGifts: decoration_gifts === "yes",
    needsPhotographers: photography === "yes",
  };
}

function mapServicesToNotify(raw: unknown): EventRequestServiceQuestionKey[] {
  if (!Array.isArray(raw)) {
    throw new EventRequestSubmitResponseError("servicesToNotify must be an array.");
  }
  const mapped: EventRequestServiceQuestionKey[] = [];
  const seen = new Set<EventRequestServiceQuestionKey>();
  for (const item of raw) {
    if (typeof item !== "string") {
      throw new EventRequestSubmitResponseError("servicesToNotify contains invalid values.");
    }
    const key = BACKEND_SERVICE_TO_FE[item];
    if (!key) {
      throw new EventRequestSubmitResponseError("servicesToNotify contains unsupported values.");
    }
    if (seen.has(key)) continue;
    seen.add(key);
    mapped.push(key);
  }
  // Stable FE service order
  return EVENT_REQUEST_SERVICE_KEYS.filter((key) => seen.has(key));
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((value, index) => value === right[index]);
}

/**
 * Validates HTTP 201 body and maps it to the frontend success model.
 * Inconsistencies vs the submitted snapshot are treated as unconfirmed (caller).
 */
export function mapEventRequestSubmitResponse(
  payload: unknown,
  snapshot: EventRequestSubmitSnapshot,
): EventRequestSubmitResult {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new EventRequestSubmitResponseError("Response body must be an object.");
  }
  const dto = payload as EventRequestCreateResponseDto;

  const id = asNonEmptyText(dto.id);
  if (!id) {
    throw new EventRequestSubmitResponseError("Response id is missing.");
  }

  const createdAt = asNonEmptyText(dto.createdAt);
  if (!createdAt) {
    throw new EventRequestSubmitResponseError("Response createdAt is missing.");
  }

  const eventDate = asNonEmptyText(dto.eventDate);
  if (!eventDate || !parseLocalIsoDate(eventDate)) {
    throw new EventRequestSubmitResponseError("Response eventDate is invalid.");
  }
  if (eventDate !== snapshot.eventDate) {
    throw new EventRequestSubmitResponseError("Response eventDate does not match snapshot.");
  }

  if (!isEventRequestBackendEventType(dto.eventType)) {
    throw new EventRequestSubmitResponseError("Response eventType is unsupported.");
  }
  if (dto.eventType !== snapshot.eventTypeId) {
    throw new EventRequestSubmitResponseError("Response eventType does not match snapshot.");
  }

  const eventTypeLabel = asNonEmptyText(dto.eventTypeLabel);
  if (!eventTypeLabel) {
    throw new EventRequestSubmitResponseError("Response eventTypeLabel is missing.");
  }

  const notifiedGroups = mapServicesToNotify(dto.servicesToNotify);
  const expected = selectedServiceGroupsFromAnswers(snapshot.services);
  if (!sameStringSet(notifiedGroups, expected)) {
    throw new EventRequestSubmitResponseError(
      "Response servicesToNotify does not match submitted services.",
    );
  }
  if (notifiedGroups.length === 0) {
    throw new EventRequestSubmitResponseError("Response servicesToNotify is empty.");
  }

  return {
    id,
    createdAt,
    eventTypeLabel,
    notifiedGroups,
  };
}

export function assertKnownBackendEventTypes(): void {
  if (EVENT_REQUEST_BACKEND_EVENT_TYPES.length !== 6) {
    throw new Error("Unexpected backend event-type count.");
  }
}
