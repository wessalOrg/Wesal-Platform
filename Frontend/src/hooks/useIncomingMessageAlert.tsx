"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import MessageNotificationBanner, {
  type MessageNotificationPayload,
} from "@/components/messages/MessageNotificationBanner";
import { useMessagesInbox } from "@/components/messages/MessagesInboxProvider";
import { conversationListPreview } from "@/lib/conversation-display";
import { isSameUserId } from "@/lib/current-user";
import { createMessageDeliveryLedger } from "@/lib/message-delivery-ledger";
import { isAdminRole, isHallOwnerRole, isProfessionalRole } from "@/lib/account-role";
import { isAdministrationConversation } from "@/lib/conversation-classification";
import { professionalAdminMessagesPath } from "@/lib/account-profile-path";
import { ownerAdminMessagesPath } from "@/lib/hall-owner-query-keys";
import { conversationMessagesPath } from "@/constants/seekerDashboardNav";
import { useAccountAccess } from "@/hooks/useAccountAccess";
import { subscribeIncomingMessages } from "@/services/conversation-realtime";
import { useAuthenticatedRequestScope } from "@/hooks/useAuthenticatedRequestScope";
import type { AuthenticatedAccount } from "@/lib/authenticated-account";
import { isConversationActivelyViewed, readConversationViewing, serverConversationViewing, subscribeConversationViewing } from "@/lib/conversation-viewing";

const GROUP_WINDOW_MS = 4500;

/** Opens the floating inbox / rich toast on a new message (self + active-view suppressed). */
export default function IncomingMessageAlert() {
  const inbox = useMessagesInbox();
  const router = useRouter();
  const { role } = useAccountAccess();
  const { account, scope, isCurrent } = useAuthenticatedRequestScope(inbox.canUseMessaging, inbox.currentUserId ?? "");
  const [notification, setNotification] = useState<{
    account: AuthenticatedAccount; item: MessageNotificationPayload;
  } | null>(null);
  const viewing = useSyncExternalStore(subscribeConversationViewing, readConversationViewing, serverConversationViewing);
  const banner = notification?.account === account && inbox.canUseMessaging &&
    !(viewing.account === account && viewing.conversationId === notification.item.conversationId)
    ? notification.item : null;
  const groupRef = useRef<{ conversationId: string; at: number } | null>(null);
  const openedBanner = useRef<MessageNotificationPayload | null>(null);
  const { deliveries } = useMemo(() => ({ scope, deliveries: createMessageDeliveryLedger() }), [scope]);
  useLayoutEffect(() => () => deliveries.clear(), [deliveries]);
  useLayoutEffect(() => { groupRef.current = null; }, [scope]);

  const { canUseMessaging, currentUserId, openInbox, closeInbox, selectConversation, conversations } =
    inbox;
  const conversationsRef = useRef(conversations);
  useLayoutEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    if (!canUseMessaging || !account || !isCurrent() || !isSameUserId(account.userId, currentUserId)) return;
    const captured = scope.capture();
    return subscribeIncomingMessages((payload) => {
      if (!captured() || !isCurrent()) return;
      const message = payload?.message;
      const conversationId = payload?.conversationId;
      if (!message || !conversationId) return;
      // 13.5 — never alert the sender about their own outgoing message.
      if (isSameUserId(message.senderUserId, currentUserId)) return;
      // Remember actively viewed deliveries too: closing the panel must not alert a replay.
      // Legacy consumers can supply an unidentified alert. Keep it independent;
      // only a reliable ID proves duplication. The hub reconciles malformed raw events.
      if (deliveries.accept(conversationId, message.id) === "duplicate") return;

      // 13.5 — suppress popup only while actively reading this conversation.
      if (isConversationActivelyViewed(conversationId, account)) return;

      const preview = conversationListPreview(
        message.content,
        Boolean(message.hasAttachment),
      );
      // §13.6 — MessageSentEvent has no avatar; reuse inbox peer avatar when known.
      const peerAvatar =
        conversationsRef.current
          .find((item) => item.conversationId === conversationId)
          ?.otherParticipantAvatarUrl?.trim() || null;
      const now = Date.now();
      const grouping =
        groupRef.current?.conversationId === conversationId &&
        now - groupRef.current.at < GROUP_WINDOW_MS;

      setNotification((previousNotification) => {
        const previous = previousNotification?.account === account ? previousNotification.item : null;
        if (grouping && previous?.conversationId === conversationId) {
          const newer = Date.parse(message.sentAt) >= Date.parse(previous.sentAt);
          return { account, item: {
            ...previous,
            preview: newer ? preview || previous.preview : previous.preview,
            sentAt: newer ? message.sentAt : previous.sentAt,
            messageCount: previous.messageCount + 1,
            senderName: message.senderName || previous.senderName,
            senderAvatarUrl: peerAvatar || previous.senderAvatarUrl,
          } };
        }
        return { account, item: {
          conversationId,
          senderName: message.senderName,
          senderAvatarUrl: peerAvatar,
          preview,
          sentAt: message.sentAt,
          messageCount: 1,
        } };
      });
      groupRef.current = { conversationId, at: now };
    });
  }, [canUseMessaging, currentUserId, account, scope, isCurrent, deliveries]);

  const closeBanner = useCallback(() => {
    if (isCurrent()) setNotification(null);
  }, [isCurrent]);

  const openBanner = useCallback(
    (item: MessageNotificationPayload) => {
      if (!isCurrent() || notification?.account !== account || notification.item !== item) return;
      if (openedBanner.current === item || !item.conversationId.trim() || /[\u0000-\u001f\u007f]/.test(item.conversationId)) return;
      openedBanner.current = item;
      if (isAdminRole(role)) {
        // The admin page owns this thread; don't load a competing floating thread.
        closeInbox();
      } else {
        selectConversation(item.conversationId);
        if (!isCurrent()) return;
        openInbox(item.conversationId);
      }
      if (!isCurrent()) return;
      const row = conversationsRef.current.find(row => row.conversationId === item.conversationId);
      const administration = isAdministrationConversation(row);
      router.push(
        administration && isProfessionalRole(role) ? professionalAdminMessagesPath(item.conversationId)
          : administration && isHallOwnerRole(role) ? ownerAdminMessagesPath(row?.hallId, item.conversationId)
          : conversationMessagesPath(role, { conversationId: item.conversationId }),
      );
      setNotification(null);
    },
    [openInbox, closeInbox, role, router, selectConversation, isCurrent, account, notification],
  );

  return (
    <MessageNotificationBanner item={banner} onOpen={openBanner} onClose={closeBanner} />
  );
}
