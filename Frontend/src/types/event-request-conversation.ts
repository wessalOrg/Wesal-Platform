/**
 * Frontend presentation model for an Event Request conversation context card.
 *
 * Authoritative source: GET /conversations/{id} ConversationResponse Event Request
 * fields (EventRequestId, EventRequestSeekerName, EventRequestDate,
 * EventRequestType / EventRequestTypeLabel, EventRequestService).
 * Message-payload recognizers remain isolated forward-compat helpers only.
 */
export const EVENT_REQUEST_CONTEXT_SERVICE_TYPES = [
  "HALL",
  "DECORATION_GIFTS",
  "PHOTOGRAPHY",
] as const;

export type EventRequestContextServiceType =
  (typeof EVENT_REQUEST_CONTEXT_SERVICE_TYPES)[number];

export type EventRequestConversationContext = {
  /** Stable request id when provided; never derived from visible text. */
  eventRequestId: string | null;
  /** Name entered on the Event Request form. */
  seekerName: string;
  /** Calendar date `YYYY-MM-DD` (not conversation/notification timestamps). */
  eventDate: string;
  /** Human-readable event-type label (never a SCREAMING_SNAKE enum). */
  eventTypeLabel: string;
  /** Confirmed service discriminator for the provider in this conversation. */
  serviceType: EventRequestContextServiceType;
};
