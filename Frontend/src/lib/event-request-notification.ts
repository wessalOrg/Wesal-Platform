import { isEventCoordinatorRole, isHallOwnerRole, isPhotographerRole } from "@/lib/account-role";
import {
  EVENT_REQUEST_BACKEND_EVENT_TYPES,
  isEventRequestBackendEventType,
  type EventRequestBackendEventType,
} from "@/lib/event-request-config-map";
import { formatEventRequestDateOnly } from "@/lib/event-request-validation";
import { translate } from "@/i18n/translate";
import type { UiLang } from "@/i18n/types";
import type { PlatformNotificationMetadata, PlatformNotificationType } from "@/types/platform-notification";

/**
 * Backend NotificationKind names (JsonStringEnumConverter) → FE surface types.
 * Source: Wesal.Domain.Notifications.NotificationKind (46–48).
 */
export const EVENT_REQUEST_NOTIFICATION_KINDS = {
  EVENT_REQUEST_HALL: "event_request_hall",
  EVENT_REQUEST_DECORATION_GIFTS: "event_request_decoration_gifts",
  EVENT_REQUEST_PHOTOGRAPHY: "event_request_photography",
} as const;

export type EventRequestNotificationType =
  (typeof EVENT_REQUEST_NOTIFICATION_KINDS)[keyof typeof EVENT_REQUEST_NOTIFICATION_KINDS];

/** Frontend i18n keys for structured fallback. Backend title/body remain authoritative when present. */
export const EVENT_REQUEST_NOTIFICATION_COPY = {
  event_request_hall: {
    titleKey: "notify.eventRequest.hall.title",
    bodyKey: "notify.eventRequest.hall.body",
  },
  event_request_decoration_gifts: {
    titleKey: "notify.eventRequest.decorationGifts.title",
    bodyKey: "notify.eventRequest.decorationGifts.body",
  },
  event_request_photography: {
    titleKey: "notify.eventRequest.photography.title",
    bodyKey: "notify.eventRequest.photography.body",
  },
} as const satisfies Record<
  EventRequestNotificationType,
  { titleKey: string; bodyKey: string }
>;

/** Presentation-only mapping for payload eventType enums (not a config API replacement). */
export const EVENT_REQUEST_NOTIFICATION_EVENT_TYPE_KEYS = {
  GRADUATION: "notify.eventRequest.eventTypes.graduation",
  WEDDING: "notify.eventRequest.eventTypes.wedding",
  NEWBORN: "notify.eventRequest.eventTypes.newborn",
  WORKSHOP: "notify.eventRequest.eventTypes.workshop",
  IMPORTANT_EVENT: "notify.eventRequest.eventTypes.importantEvent",
  YOUTH_PARTY: "notify.eventRequest.eventTypes.youthParty",
} as const satisfies Record<EventRequestBackendEventType, string>;

export const EVENT_REQUEST_NOTIFICATION_SERVICE_TYPES = [
  "HALL",
  "DECORATION_GIFTS",
  "PHOTOGRAPHY",
] as const;

export type EventRequestNotificationServiceType =
  (typeof EVENT_REQUEST_NOTIFICATION_SERVICE_TYPES)[number];

const KIND_EXPECTED_SERVICE: Record<
  EventRequestNotificationType,
  EventRequestNotificationServiceType
> = {
  event_request_hall: "HALL",
  event_request_decoration_gifts: "DECORATION_GIFTS",
  event_request_photography: "PHOTOGRAPHY",
};

export function isEventRequestNotification(
  type: string,
): type is EventRequestNotificationType {
  return Object.values(EVENT_REQUEST_NOTIFICATION_KINDS).some((value) => value === type);
}

export function isEventRequestNotificationKind(kind: unknown): boolean {
  return typeof kind === "string" && Object.hasOwn(EVENT_REQUEST_NOTIFICATION_KINDS, kind.trim());
}

export function canReceiveEventRequestNotification(
  type: PlatformNotificationType,
  role?: string | null,
): boolean {
  switch (type) {
    case "event_request_hall":
      return isHallOwnerRole(role);
    case "event_request_decoration_gifts":
      return isEventCoordinatorRole(role);
    case "event_request_photography":
      return isPhotographerRole(role);
    default:
      return true;
  }
}

/** Both REST ConversationId and realtime TargetId refer to the existing Guid conversation. */
export function eventRequestConversationId(value: unknown): string | null {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim()) &&
    value.trim() !== "00000000-0000-0000-0000-000000000000"
    ? value.trim()
    : null;
}

/**
 * Formats a calendar `YYYY-MM-DD` for notification copy without timezone day-shift.
 * Returns null for missing/invalid values (never "Invalid Date").
 */
export function formatEventRequestNotificationDate(
  value: unknown,
  lang: UiLang = "ar",
): string | null {
  return formatEventRequestDateOnly(value, lang);
}

/**
 * Resolves payload eventType for display.
 * - Known backend enums → localized labels (never expose GRADUATION etc.).
 * - Already human-readable labels → returned as-is.
 * - Unknown ALL_CAPS codes → null (caller falls back to server text / generic).
 */
export function resolveEventRequestNotificationEventTypeLabel(
  value: unknown,
  lang: UiLang = "ar",
): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  if (!label) return null;
  if (isEventRequestBackendEventType(label)) {
    return translate(EVENT_REQUEST_NOTIFICATION_EVENT_TYPE_KEYS[label], lang);
  }
  // Reject unknown machine identifiers; keep human-readable labels.
  if (/^[A-Z][A-Z0-9_]*$/.test(label)) return null;
  return label;
}

/**
 * Notification presentation helper: localizes known enums; keeps human labels.
 */
export function eventRequestNotificationEventTypeLabel(
  value: unknown,
  lang: UiLang = "ar",
): string | null {
  return resolveEventRequestNotificationEventTypeLabel(value, lang);
}

/**
 * Conversation-context / Task 6 helper: accepts human-readable labels only.
 * Raw backend enums are rejected here so INT-04 notification localization
 * does not silently change conversation-context contracts (INT-05).
 */
export function acceptHumanReadableEventTypeLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  if (!label) return null;
  if (/^[A-Z][A-Z0-9_]*$/.test(label)) return null;
  return label;
}

export function isEventRequestNotificationServiceType(
  value: unknown,
): value is EventRequestNotificationServiceType {
  return (
    typeof value === "string" &&
    (EVENT_REQUEST_NOTIFICATION_SERVICE_TYPES as readonly string[]).includes(value.trim())
  );
}

/** True when structured serviceType conflicts with the mapped notification kind. */
export function eventRequestServiceTypeMatchesKind(
  type: EventRequestNotificationType,
  serviceType: unknown,
): boolean {
  if (!isEventRequestNotificationServiceType(serviceType)) return false;
  return KIND_EXPECTED_SERVICE[type] === serviceType.trim();
}

export function eventRequestNotificationCopyKeys(
  type: PlatformNotificationType,
): { titleKey: string; bodyKey: string } | null {
  if (!isEventRequestNotification(type)) return null;
  return EVENT_REQUEST_NOTIFICATION_COPY[type];
}

/**
 * Builds safe i18n params from confirmed metadata fields.
 * Returns null when required display fields are incomplete.
 */
export function eventRequestNotificationParams(
  metadata: PlatformNotificationMetadata | null | undefined,
  lang: UiLang = "ar",
): Record<string, string> | null {
  if (!metadata) return null;
  const name =
    typeof metadata.user_name === "string" ? metadata.user_name.trim() : "";
  const date = formatEventRequestNotificationDate(metadata.date, lang);
  const eventType = resolveEventRequestNotificationEventTypeLabel(
    metadata.event_type,
    lang,
  );
  if (!name || !date || !eventType) return null;
  return { name, date, eventType };
}

/** True when optional structured Event Request payload fields are present enough to surface. */
export function hasEventRequestStructuredPayload(
  metadata: PlatformNotificationMetadata | null | undefined,
): boolean {
  if (!metadata) return false;
  return Boolean(
    metadata.event_request_id ||
      metadata.seeker_id ||
      metadata.user_name ||
      metadata.date ||
      metadata.event_type ||
      metadata.service_type,
  );
}

export function assertEventRequestNotificationEventTypes(): void {
  if (EVENT_REQUEST_BACKEND_EVENT_TYPES.length !== 6) {
    throw new Error("Unexpected Event Request event-type count.");
  }
}
