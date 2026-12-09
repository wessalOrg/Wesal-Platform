import {
  ADMIN_MANAGEMENT_PATH,
  HALL_OWNER_HALLS_PATH,
  REGULAR_PROFILE_PATH,
  adminHallSubmissionPath,
  professionalAdminMessagesPath,
  adminAccountMessagesPath,
  ADMIN_MESSAGES_PATH,
} from "@/lib/account-profile-path";
import {
  conversationMessagesPath,
  SEEKER_BOOKINGS_PATH,
  SEEKER_MESSAGES_PATH,
  SEEKER_OFFERS_PATH,
  seekerAcceptedDepositPath,
  seekerBookingContactPath,
} from "@/constants/seekerDashboardNav";
import {
  ownerAdminMessagesPath,
  ownerBookingsPath,
  ownerHallNotificationsPath,
} from "@/lib/hall-owner-query-keys";
import { formatRelativeTime } from "@/lib/relative-time";
import { eventRequestConversationId, isEventRequestNotification } from "@/lib/event-request-notification";
import { isAdminRole, isHallOwnerRole, isProfessionalRole } from "@/lib/account-role";
import type { WesalRole } from "@/types/session";
import type {
  NotificationAudience,
  PlatformNotification,
  PlatformNotificationType,
} from "@/types/platform-notification";

export function resolveNotificationActionUrl(
  type: PlatformNotificationType,
  metadata: PlatformNotification["metadata"] = {},
  actionUrl?: string | null,
  audience?: NotificationAudience,
  role?: WesalRole | null,
): string {
  if (isEventRequestNotification(type)) {
    const base = type === "event_request_hall" ? "/owner/messages" : SEEKER_MESSAGES_PATH;
    const id = eventRequestConversationId(metadata.conversation_id);
    return id ? `${base}?conversation_id=${encodeURIComponent(id)}` : base;
  }
  const explicit = actionUrl?.trim();
  const hallId = metadata.hall_id?.trim() || "";
  const bookingId = metadata.booking_id?.trim() || "";
  const conversationId = metadata.conversation_id?.trim() || "";
  if (type === "new_message") {
    // Old persisted links can reference the public/seeker/owner interface.
    // Only extract IDs/known query options from supported internal message routes.
    const link = explicit && /^\/(?:messages(?:\/[^/?#]+)?|profile\/messages|owner\/messages|admin\/messages)(?:[?#]|$)/.test(explicit)
      ? new URL(explicit, "https://wesal.invalid") : null;
    let legacyId = link?.searchParams.get("conversation_id")?.trim() || "";
    if (!legacyId && link?.pathname.startsWith("/messages/")) {
      try { legacyId = decodeURIComponent(link.pathname.slice("/messages/".length)).trim(); } catch { /* Invalid encoding cannot identify a conversation. */ }
    }
    const id = conversationId || legacyId;
    const recipientRole = role || (audience === "admin" ? "Admin" : audience === "owner" ? "HallOwner" : null);
    if (/[\u0000-\u001f\u007f]/.test(id)) return conversationMessagesPath(recipientRole);
    if (!isAdminRole(recipientRole) && id && link && (!conversationId || conversationId === legacyId) &&
      (!role || link.pathname.startsWith("/messages/"))) return explicit!;
    const contactAdmin = link?.searchParams.get("contact") === "admin";
    const hall = link?.searchParams.get("hallId") || hallId || null;
    const base = isAdminRole(recipientRole)
      ? id ? adminAccountMessagesPath(id, link?.searchParams.get("peer")) : ADMIN_MESSAGES_PATH
      : contactAdmin && isProfessionalRole(recipientRole) ? professionalAdminMessagesPath(id || null)
      : contactAdmin && isHallOwnerRole(recipientRole) ? ownerAdminMessagesPath(hall, id || null)
      : conversationMessagesPath(recipientRole, { conversationId: id, hallId: hall });
    const destination = new URL(base, "https://wesal.invalid");
    for (const key of ["hallId", "attach"] as const) {
      const value = link?.searchParams.get(key);
      if (value) destination.searchParams.set(key, value);
    }
    return destination.pathname + destination.search;
  }
  const postId = metadata.post_id?.trim() || "";
  const offerId = metadata.offer_id?.trim() || "";
  const staleOwnerBookingHref =
    type === "booking_submitted" &&
    audience === "owner" &&
    typeof explicit === "string" &&
    (explicit === SEEKER_BOOKINGS_PATH ||
      explicit.startsWith(`${SEEKER_BOOKINGS_PATH}?`));
  const staleAcceptedMessagesHref =
    type === "booking_accepted" &&
    audience !== "owner" &&
    typeof explicit === "string" &&
    explicit.startsWith("/messages");
  if (explicit && !staleOwnerBookingHref && !staleAcceptedMessagesHref) return explicit;

  switch (type) {
    case "welcome":
      return "/halls";
    case "booking_submitted":
      if (audience === "owner") {
        return hallId
          ? ownerHallNotificationsPath(hallId, bookingId || null)
          : ownerBookingsPath(bookingId || null);
      }
      return SEEKER_BOOKINGS_PATH;
    case "booking_accepted":
      if (conversationId) return seekerAcceptedDepositPath(bookingId, conversationId);
      return bookingId ? seekerBookingContactPath(bookingId) : SEEKER_BOOKINGS_PATH;
    case "booking_rejected":
      return bookingId ? seekerBookingContactPath(bookingId) : SEEKER_BOOKINGS_PATH;
    case "booking_cancelled":
      return hallId
        ? ownerHallNotificationsPath(hallId, bookingId || null)
        : "/owner/bookings";
    case "hall_submitted":
      return HALL_OWNER_HALLS_PATH;
    case "hall_approved":
      return hallId ? ownerAdminMessagesPath(hallId) : HALL_OWNER_HALLS_PATH;
    case "hall_rejected":
      return ownerAdminMessagesPath(hallId || null);
    case "hall_review_request":
      return hallId ? adminHallSubmissionPath(hallId) : ADMIN_MANAGEMENT_PATH;
    case "registration_rejected":
    case "registration_needs_changes":
    case "account_needs_edit":
    case "account_rejected":
      return professionalAdminMessagesPath(conversationId || null);
    case "offer_published":
    case "offer_edits_saved":
    case "offer_ending_soon":
    case "offer_ended":
    case "offer_stopped":
      return offerId
        ? `/discover?offer=${encodeURIComponent(offerId)}`
        : SEEKER_OFFERS_PATH;
    case "post_edits_saved":
    case "post_comment":
    case "post_comment_reply":
      return postId ? `/posts/${encodeURIComponent(postId)}` : REGULAR_PROFILE_PATH;
    case "account_approved":
    case "account_received":
    case "account_pending":
    case "account_unlocked":
      return REGULAR_PROFILE_PATH;
    case "offer_deleted":
    case "post_deleted":
    case "publishing_restricted":
    case "account_locked":
    case "subscription":
      return `${REGULAR_PROFILE_PATH}/notifications`;
    default:
      return "/notifications";
  }
}

export function formatNotificationTime(iso: string): string {
  return formatRelativeTime(iso);
}
