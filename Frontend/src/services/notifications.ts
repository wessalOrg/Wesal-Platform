import api from "@/lib/api";
import { getAccessToken } from "@/lib/auth-token";
import { isDemoModeEnabled } from "@/lib/demo-mode";
import {
  eventRequestNotificationCopyKeys,
  eventRequestNotificationParams,
  eventRequestServiceTypeMatchesKind,
  isEventRequestNotification,
} from "@/lib/event-request-notification";
import { getStoredUiLang } from "@/lib/language";
import { mapServerNotification } from "@/lib/platform-notification-mapper";
import { resolveNotificationActionUrl } from "@/lib/platform-notification-routes";
import { getStoredAuth } from "@/lib/auth-storage";
import { roleFromAccountSignals } from "@/lib/account-role";
import type { WesalRole } from "@/types/session";
import type { PlatformNotification } from "@/types/platform-notification";
import { ApiError } from "@/lib/api-error";

/**
 * The durable notifications inbox (`GET /notifications`). Demo/stub login has no server
 * session, so it stays on the local store instead of calling the API.
 */
export function notificationsUseMock(): boolean {
  if (!isDemoModeEnabled()) return false;
  const token = getAccessToken();
  return !token || token.startsWith("stub-");
}

/** Mirrors `UserNotificationDto`; enums are serialized as their C# names. */
type ApiUserNotification = {
  payloadJson?: string | null;
  id?: string;
  /** `NotificationKind` name (the DTO exposes it as `type`). */
  type?: string;
  kind?: string;
  title?: string;
  body?: string;
  createdAt?: string;
  isRead?: boolean;
  readAt?: string | null;
  /** `NotificationActionTarget` name. */
  actionTarget?: string | null;
  targetId?: string | null;
  conversationId?: string | null;
  ConversationId?: string | null;
  senderName?: string | null;
  SenderName?: string | null;
  senderAvatarUrl?: string | null;
  SenderAvatarUrl?: string | null;
  messagePreview?: string | null;
  MessagePreview?: string | null;
  messageCount?: number | null;
  MessageCount?: number | null;
};

type ApiPagedUserNotifications = {
  items?: ApiUserNotification[] | null;
  pageNumber?: number;
  pageSize?: number;
  totalCount?: number;
  totalPages?: number;
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
};

type NotificationPage = {
  items: PlatformNotification[];
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

function mapInboxItem(item: ApiUserNotification, recipientRole?: WesalRole | null): PlatformNotification | null {
  if (!item || typeof item !== "object") return null;
  const id = String(item.id ?? "").trim();
  if (!id) return null;

  const mapped = mapServerNotification({
    kind: item.type ?? item.kind,
    payloadJson: item.payloadJson,
    title: item.title,
    body: item.body,
    targetId: item.targetId,
    actionTarget: item.actionTarget,
    conversationId: item.conversationId ?? item.ConversationId,
    senderName: item.senderName ?? item.SenderName,
    senderAvatarUrl: item.senderAvatarUrl ?? item.SenderAvatarUrl,
    messagePreview: item.messagePreview ?? item.MessagePreview,
    messageCount: item.messageCount ?? item.MessageCount,
  }, recipientRole);
  if (!mapped) return null;

  const copy = isEventRequestNotification(mapped.type)
    ? eventRequestNotificationCopyKeys(mapped.type)
    : null;
  const lang = getStoredUiLang();
  const params =
    copy != null
      ? eventRequestNotificationParams(mapped.metadata, lang) ?? Object.create(null)
      : Object.create(null);

  // Soft mismatch note: kind vs payload.serviceType stays in metadata; do not drop the row
  // when server title/body are present (backend remains authoritative for delivery).
  if (
    isEventRequestNotification(mapped.type) &&
    mapped.metadata.service_type &&
    !eventRequestServiceTypeMatchesKind(mapped.type, mapped.metadata.service_type)
  ) {
    // Keep metadata.service_type as received for debugging; display still uses server text.
  }

  const hasServerCopy = Boolean(mapped.title.trim() || mapped.body.trim());
  const canUseStructuredFallback =
    copy != null && Object.keys(params as Record<string, string>).length > 0;
  // Backend title/body stay primary. Keys apply only when copy is missing and params are complete.
  const titleKey =
    !hasServerCopy && canUseStructuredFallback ? (copy?.titleKey ?? "") : "";
  const bodyKey =
    !hasServerCopy && canUseStructuredFallback ? (copy?.bodyKey ?? "") : "";

  return {
    id,
    type: mapped.type,
    audience: mapped.audience,
    title: mapped.title,
    body: mapped.body,
    message: mapped.body,
    action_url: resolveNotificationActionUrl(
      mapped.type,
      mapped.metadata,
      mapped.action_url,
      mapped.audience,
    ),
    action_label: mapped.actionLabel,
    metadata: mapped.metadata,
    is_read: Boolean(item.isRead ?? item.readAt),
    created_at: typeof item.createdAt === "string" && item.createdAt.trim() ? item.createdAt.trim() : new Date().toISOString(),
    tone: mapped.tone,
    titleKey,
    bodyKey,
    params: params as Record<string, string>,
  };
}

/** Loads the authenticated user's durable inbox, newest first. */
export async function fetchServerNotifications(
  page = 1,
  pageSize = 40,
  signal?: AbortSignal,
): Promise<NotificationPage> {
  const user = getStoredAuth()?.user;
  const recipientRole = roleFromAccountSignals(user?.role, user?.accountType);
  const { data } = await api.get<ApiPagedUserNotifications>("/notifications", {
    params: { page, pageSize },
    timeout: 8000,
    signal,
  });
  if (!data || !Array.isArray(data.items) ||
      !Number.isInteger(data.pageNumber) || Number(data.pageNumber) < 1 ||
      !Number.isInteger(data.pageSize) || Number(data.pageSize) < 1 ||
      !Number.isInteger(data.totalCount) || Number(data.totalCount) < 0 ||
      !Number.isInteger(data.totalPages) || Number(data.totalPages) < 0 ||
      typeof data.hasPreviousPage !== "boolean" || typeof data.hasNextPage !== "boolean") {
    throw new Error("Invalid notifications pagination response.");
  }
  return { items: data.items.map(item => mapInboxItem(item, recipientRole)).filter((item): item is PlatformNotification => Boolean(item)),
    pageNumber: data.pageNumber!, pageSize: data.pageSize!, totalCount: data.totalCount!,
    totalPages: data.totalPages!, hasPreviousPage: data.hasPreviousPage, hasNextPage: data.hasNextPage };
}

export async function markServerNotificationRead(notificationId: string, signal?: AbortSignal): Promise<void> {
  await api.put(`/notifications/${notificationId}/read`, undefined, { timeout: 8000, signal });
}

export async function markAllServerNotificationsRead(signal?: AbortSignal): Promise<void> {
  await api.put("/notifications/read-all", undefined, { timeout: 8000, signal });
}

/** GET /notifications/unread-count — authoritative badge total. */
export async function fetchNotificationsUnreadCount(signal?: AbortSignal): Promise<number> {
  const { data } = await api.get<unknown>("/notifications/unread-count", {
    timeout: 8000,
    signal,
  });
  let count: unknown = data;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const root = data as { count?: unknown; Count?: unknown; unreadCount?: unknown; UnreadCount?: unknown };
    count = root.count ?? root.Count ?? root.unreadCount ?? root.UnreadCount;
  }
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
    // A malformed success must follow the existing failure path, preserving the
    // session store's last authoritative value (or its initial unknown state).
    throw new ApiError("Invalid notification unread count", 502);
  }
  return count;
}
