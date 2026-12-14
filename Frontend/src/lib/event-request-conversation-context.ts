import {
  acceptHumanReadableEventTypeLabel,
  resolveEventRequestNotificationEventTypeLabel,
} from "@/lib/event-request-notification";
import { parseLocalIsoDate } from "@/lib/event-request-validation";
import type {
  EventRequestContextServiceType,
  EventRequestConversationContext,
} from "@/types/event-request-conversation";
import { EVENT_REQUEST_CONTEXT_SERVICE_TYPES } from "@/types/event-request-conversation";
import type { UiLang } from "@/lib/language";
import type { ThreadMessage } from "@/types/messages";

/** Authoritative ConversationResponse Event Request fields after FE transport mapping. */
export type ConversationEventRequestDetails = {
  conversationId: string;
  eventRequestId: string | null;
  eventRequestSeekerName: string | null;
  eventRequestDate: string | null;
  eventRequestType: string | null;
  eventRequestTypeLabel: string | null;
  eventRequestService: string | null;
};

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function isEventRequestContextServiceType(
  value: unknown,
): value is EventRequestContextServiceType {
  return (
    typeof value === "string" &&
    (EVENT_REQUEST_CONTEXT_SERVICE_TYPES as readonly string[]).includes(value.trim())
  );
}

export function eventRequestContextServiceLabelKey(
  serviceType: EventRequestContextServiceType,
): string {
  switch (serviceType) {
    case "HALL":
      return "messages.eventRequest.services.hall";
    case "DECORATION_GIFTS":
      return "messages.eventRequest.services.decorationGifts";
    case "PHOTOGRAPHY":
      return "messages.eventRequest.services.photography";
  }
}

/**
 * Builds a safe context object from confirmed field values.
 * Returns null when any required display field is missing or unsafe.
 */
export function buildEventRequestConversationContext(input: {
  eventRequestId?: unknown;
  seekerName?: unknown;
  eventDate?: unknown;
  eventTypeLabel?: unknown;
  serviceType?: unknown;
}): EventRequestConversationContext | null {
  const seekerName = asText(input.seekerName);
  const rawDate = asText(input.eventDate);
  const eventDate = parseLocalIsoDate(rawDate) ? rawDate : "";
  const eventTypeLabel = acceptHumanReadableEventTypeLabel(input.eventTypeLabel);
  const serviceType = isEventRequestContextServiceType(input.serviceType)
    ? (asText(input.serviceType) as EventRequestContextServiceType)
    : null;
  if (!seekerName || !eventDate || !eventTypeLabel || !serviceType) return null;
  const eventRequestId = asText(input.eventRequestId) || null;
  return {
    eventRequestId,
    seekerName,
    eventDate,
    eventTypeLabel,
    serviceType,
  };
}

/**
 * Maps authoritative ConversationResponse Event Request fields into the
 * presentation model. Requires a conversation-id match; never invents fields.
 *
 * Event type display: prefer localizing EventRequestType (UI language), then
 * fall back to a human-readable EventRequestTypeLabel (backend Arabic labels).
 */
export function mapEventRequestContextFromConversationDetails(
  details: ConversationEventRequestDetails,
  expectedConversationId: string,
  lang: UiLang = "ar",
): EventRequestConversationContext | null {
  const expected = expectedConversationId.trim();
  if (!expected || details.conversationId !== expected) return null;

  const fromEnum = resolveEventRequestNotificationEventTypeLabel(
    details.eventRequestType,
    lang,
  );
  const fromLabel = acceptHumanReadableEventTypeLabel(details.eventRequestTypeLabel);
  const eventTypeLabel = fromEnum ?? fromLabel;
  if (!eventTypeLabel) return null;

  const rawDate = asText(details.eventRequestDate);
  const eventDate = parseLocalIsoDate(rawDate) ? rawDate : "";

  return buildEventRequestConversationContext({
    eventRequestId: details.eventRequestId,
    seekerName: details.eventRequestSeekerName,
    eventDate,
    eventTypeLabel,
    serviceType: details.eventRequestService,
  });
}

/**
 * Isolated legacy recognizer for thread-message DTOs.
 * Not used as the UI source when conversation details are available.
 * Must never override an authoritative conversation-details response.
 */
export function parseEventRequestConversationContext(
  raw: unknown,
): EventRequestConversationContext | null {
  const dto = asRecord(raw);
  if (!dto) return null;

  const nested = asRecord(dto.eventRequestContext ?? dto.EventRequestContext);
  const source = nested ?? dto;

  let fromPayload: Record<string, unknown> | null = null;
  const payloadJson = source.payloadJson ?? source.PayloadJson;
  if (typeof payloadJson === "string" && payloadJson.trim()) {
    try {
      const parsed: unknown = JSON.parse(payloadJson);
      fromPayload = asRecord(parsed);
    } catch {
      fromPayload = null;
    }
  }

  const fields = fromPayload ?? source;
  return buildEventRequestConversationContext({
    eventRequestId:
      fields.eventRequestId ??
      fields.EventRequestId ??
      fields.contextEventRequestId ??
      fields.ContextEventRequestId,
    seekerName:
      fields.fullName ??
      fields.FullName ??
      fields.seekerName ??
      fields.SeekerName ??
      fields.contextEventRequestFullName ??
      fields.ContextEventRequestFullName,
    eventDate:
      fields.eventDate ??
      fields.EventDate ??
      fields.contextEventRequestDate ??
      fields.ContextEventRequestDate,
    eventTypeLabel:
      fields.eventTypeLabel ??
      fields.EventTypeLabel ??
      fields.eventType ??
      fields.EventType,
    serviceType:
      fields.serviceType ??
      fields.ServiceType ??
      fields.contextEventRequestServiceType ??
      fields.ContextEventRequestServiceType,
  });
}

export function readEventRequestContextFromMessage(
  message: Partial<ThreadMessage> | null | undefined,
): EventRequestConversationContext | null {
  if (!message) return null;
  if (message.eventRequestContext) {
    return buildEventRequestConversationContext(message.eventRequestContext);
  }
  return parseEventRequestConversationContext(message);
}

/**
 * Picks the Event Request context for the active thread.
 * Uses stable eventRequestId when available; otherwise requires a single
 * unambiguous newest context by sentAt (same ambiguity rule as post/offer).
 */
export function findThreadEventRequestContext(
  messages: ThreadMessage[] | null | undefined,
): EventRequestConversationContext | null {
  const candidates = (messages ?? [])
    .map((message) => {
      const context = readEventRequestContextFromMessage(message);
      return context
        ? { context, time: Date.parse(message.sentAt), id: context.eventRequestId }
        : null;
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  if (!candidates.length) return null;

  const identityKey = (item: (typeof candidates)[number]) =>
    item.id ??
    JSON.stringify([
      item.context.seekerName,
      item.context.eventDate,
      item.context.eventTypeLabel,
      item.context.serviceType,
    ]);

  const keys = new Set(candidates.map(identityKey));
  if (keys.size > 1 && candidates.some((item) => !Number.isFinite(item.time))) {
    return null;
  }

  const dated = candidates.filter((item) => Number.isFinite(item.time));
  const latestTime = dated.length ? Math.max(...dated.map((item) => item.time)) : null;
  const newest =
    latestTime != null ? dated.filter((item) => item.time === latestTime) : candidates;
  if (new Set(newest.map(identityKey)).size > 1) return null;
  return newest[newest.length - 1]?.context ?? null;
}
