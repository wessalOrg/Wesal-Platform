"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useAccountAccess } from "@/hooks/useAccountAccess";
import { useConversationRealtime } from "@/hooks/useConversationRealtime";
import { useConversationThread } from "@/hooks/useConversationThread";
import { useInboxConversations } from "@/hooks/useInboxConversations";
import { useOwnedHallAccess } from "@/hooks/useOwnedHallAccess";
import { isProfessionalPublisherRole } from "@/lib/account-permissions";
import { canAccessMessaging } from "@/lib/hall-access";
import { useMessageDrafts } from "@/hooks/useMessageDrafts";
import { useThreadDeliverySync } from "@/hooks/useThreadDeliverySync";
import { getCurrentUserId, isSameUserId } from "@/lib/current-user";
import { clearConversationContext, leaveConversationContext } from "@/lib/conversation-context";
import {
  isCurrentAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount, subscribeAuthenticatedAccount,
} from "@/lib/authenticated-account";
import {
  isConversationActivelyViewed, readConversationViewing,
  subscribeConversationRead, subscribeConversationViewing,
} from "@/lib/conversation-viewing";
import { applyBookingAcceptanceFromMessage } from "@/lib/apply-booking-acceptance-from-message";
import { applyBookingRejectionFromMessage } from "@/lib/apply-booking-rejection-from-message";
import { createMessageDeliveryLedger } from "@/lib/message-delivery-ledger";
import {
  setConversationOpen,
  subscribeIncomingMessages,
  subscribeConversationReconnect,
  subscribeUnreadCounts,
} from "@/services/conversation-realtime";
import type { InboxPagination } from "@/components/messages/ConversationPagination";
import type { ConversationSummary, InboxStatus, MessageThread, ThreadStatus } from "@/types/messages";

type MessagesInboxContextValue = {
  isOpen: boolean;
  selectedId: string | null;
  /** Shared inbox refresh counter (thread + Event Request conversation details). */
  refreshEpoch: number;
  canUseMessaging: boolean;
  currentUserId: string | null;
  inboxStatus: InboxStatus;
  conversations: ConversationSummary[];
  inboxError: string | null;
  pagination: InboxPagination;
  retryInbox: () => void;
  refreshInbox: () => void;
  ensureConversation: (conversation: ConversationSummary) => void;
  threadStatus: ThreadStatus;
  thread: MessageThread | null;
  threadError: string | null;
  retryThread: () => void;
  draft: string;
  setDraft: (value: string) => void;
  sendMessage: (text: string) => Promise<boolean>;
  sendAttachment: (file: File, text: string) => Promise<boolean>;
  retrySend: (messageId: string) => void;
  openInbox: (conversationId?: string, draft?: string) => void;
  closeInbox: () => void;
  toggleInbox: () => void;
  selectConversation: (conversationId: string | null) => void;
};

const MessagesInboxContext = createContext<MessagesInboxContextValue | null>(null);

export function MessagesInboxProvider({ children }: { children: ReactNode }) {
  const realtimeAccount = useSyncExternalStore(subscribeAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount);
  const pathname = usePathname();
  const { ready, authenticated, sessionKey, userId, displayName, isHallOwner, role } =
    useAccountAccess();
  const ownerKey = ready && authenticated ? sessionKey : null;
  const canUseMessaging = Boolean(ownerKey);
  const currentUserId = userId || getCurrentUserId();
  const includeAdminAccount = isProfessionalPublisherRole(role);

  const [isOpen, setIsOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refreshEpoch, setRefreshEpoch] = useState(0);
  const [seenPathname, setSeenPathname] = useState(pathname);
  const [seenOwnerKey, setSeenOwnerKey] = useState<string | null>(ownerKey);
  const [seenAccount, setSeenAccount] = useState(realtimeAccount);
  const { draftFor, setDraft: persistDraft, restoreDraft } = useMessageDrafts(ownerKey);

  if (ownerKey !== seenOwnerKey || realtimeAccount !== seenAccount) {
    setSeenOwnerKey(ownerKey);
    setSeenAccount(realtimeAccount);
    setIsOpen(false);
    setSelectedId(null);
    setRefreshEpoch(0);
  }

  if (pathname !== seenPathname) {
    setSeenPathname(pathname);
    if (isOpen) setIsOpen(false);
  }

  const sessionReady = ownerKey === seenOwnerKey && realtimeAccount === seenAccount;
  const isEmbeddedInbox =
    pathname === "/profile/messages" ||
    pathname.startsWith("/profile/messages/") ||
    pathname === "/owner/messages" ||
    pathname.startsWith("/owner/messages/") ||
    pathname === "/admin/messages" ||
    pathname.startsWith("/admin/messages/");
  const isMessagesRoute = pathname === "/messages" || pathname.startsWith("/messages/");
  const inboxActive = Boolean(sessionReady && ownerKey && (isOpen || isEmbeddedInbox || isMessagesRoute));
  useEffect(() => {
    if (!inboxActive) clearConversationContext(realtimeAccount);
  }, [inboxActive, realtimeAccount]);
  useEffect(() => () => clearConversationContext(realtimeAccount), [realtimeAccount]);
  const inbox = useInboxConversations(ownerKey, inboxActive, includeAdminAccount);
  const selectedConversation =
    inbox.conversations.find((item) => item.conversationId === selectedId) ?? null;
  const { access: selectedHallAccess, flagsReady: selectedHallFlagsReady } = useOwnedHallAccess(
    selectedConversation?.hallId ?? null,
  );
  const threadFetchEnabled =
    !isHallOwner ||
    (selectedHallFlagsReady && canAccessMessaging(selectedHallAccess));
  const threadState = useConversationThread(
    sessionReady && ownerKey ? selectedId : null,
    ownerKey,
    refreshEpoch,
    threadFetchEnabled,
  );
  const applyIncoming = threadState.applyIncoming;
  const sendThreadMessage = threadState.send;
  const sendThreadAttachment = threadState.sendAttachment;
  const retryThreadSend = threadState.retrySend;
  const applyPreview = inbox.applyPreview;
  const applyUnreadCount = inbox.applyUnreadCount;
  const markLocalRead = inbox.markLocalRead;
  const refreshInbox = inbox.refresh;
  const ensureConversation = inbox.ensureConversation;
  useEffect(() => {
    if (!sessionReady || !ownerKey || !realtimeAccount) return;
    return subscribeConversationReconnect(refreshInbox);
  }, [sessionReady, ownerKey, realtimeAccount, refreshInbox]);

  // Presence follows the actual rendered thread, including visibility changes before React effects run.
  useEffect(() => {
    const sync = () => {
      const view = readConversationViewing();
      setConversationOpen(view.account && view.conversationId && isConversationActivelyViewed(view.conversationId, view.account)
        ? view.conversationId : null);
    };
    sync();
    const unsubscribe = subscribeConversationViewing(sync);
    return () => { unsubscribe(); setConversationOpen(null); };
  }, []);

  useEffect(() => subscribeConversationRead((account, conversationId) => {
    if (account === realtimeAccount && isConversationActivelyViewed(conversationId, account)) markLocalRead(conversationId);
  }), [markLocalRead, realtimeAccount]);

  // Keep inbox list + badge synced for every incoming message (including closed threads).
  useEffect(() => {
    if (!sessionReady || !ownerKey || !realtimeAccount) return;
    return subscribeIncomingMessages((payload) => {
      if (!payload?.conversationId || !payload.message) return;
      const own = isSameUserId(payload.message.senderUserId, currentUserId);
      const viewing = isConversationActivelyViewed(payload.conversationId, realtimeAccount);
      applyPreview(
        payload.conversationId,
        payload.message.content,
        payload.message.sentAt,
        viewing ? false : own ? null : true,
        Boolean(payload.message.hasAttachment),
        payload.message.id ?? "",
        payload.unreadMessageCount,
      );
    });
  }, [
    applyPreview,
    applyUnreadCount,
    realtimeAccount,
    currentUserId,
    ownerKey,
    sessionReady,
  ]);

  useEffect(() => {
    if (!sessionReady || !ownerKey || !realtimeAccount) return;
    return subscribeUnreadCounts((payload) => {
      if (payload.conversationId != null && typeof payload.unreadMessageCount === "number") {
        applyUnreadCount(payload.conversationId, isConversationActivelyViewed(payload.conversationId, realtimeAccount) ? 0 : payload.unreadMessageCount);
      }
    });
  }, [applyUnreadCount, realtimeAccount, ownerKey, sessionReady]);

  useConversationRealtime(
    sessionReady && ownerKey && threadFetchEnabled && inboxActive ? selectedId : null,
    ownerKey,
    (payload) => {
      if (!payload?.conversationId || !payload.message) return;
      applyIncoming(payload.message, payload.conversationId);
    },
  );

  const deliverySeedIds = useMemo(
    () => threadState.thread?.messages.map((message) => message.id) ?? null,
    [threadState.thread],
  );
  useThreadDeliverySync(
    sessionReady && ownerKey && threadFetchEnabled && inboxActive ? selectedId : null,
    ownerKey,
    threadState.status === "ready" || threadState.status === "empty",
    (message, conversationId) => {
      if (!conversationId || !message) return;
      applyIncoming(message, conversationId);
      applyPreview(
        conversationId,
        message.content,
        message.sentAt,
        isConversationActivelyViewed(conversationId, realtimeAccount) ? false
          : isSameUserId(message.senderUserId, currentUserId) ? null : true,
        Boolean(message.hasAttachment),
        message.id ?? "",
      );
    },
    deliverySeedIds,
  );

  const bookingDeliveries = useMemo(() => ({ account: realtimeAccount, ledger: createMessageDeliveryLedger() }), [realtimeAccount]);
  useEffect(() => {
    if (!isCurrentAuthenticatedAccount(bookingDeliveries.account)) return;
    const thread = threadState.thread;
    if (!thread) return;
    const hallName = thread?.hallName ?? "";
    for (const message of thread?.messages ?? []) {
      // Live, polling and initial REST history converge here. Rendering history
      // again must not emit duplicate booking-domain notifications.
      if (bookingDeliveries.ledger.accept(thread.conversationId, message.id) !== "new") continue;
      applyBookingRejectionFromMessage(message.content, hallName);
      applyBookingAcceptanceFromMessage(message.content, hallName, thread?.conversationId);
    }
  }, [threadState.thread, bookingDeliveries]);

  const closeInbox = useCallback(() => {
    setIsOpen(false);
  }, []);

  const selectConversation = useCallback((conversationId: string | null) => {
    leaveConversationContext(realtimeAccount, conversationId);
    setSelectedId(conversationId);
  }, [realtimeAccount]);

  const openInbox = useCallback(
    (conversationId?: string, draft?: string) => {
      if (!canUseMessaging) return;
      if (conversationId) {
        leaveConversationContext(realtimeAccount, conversationId);
        setSelectedId(conversationId);
        if (draft?.trim()) persistDraft(conversationId, draft.trim());
      }
      setIsOpen(true);
      setRefreshEpoch((n) => n + 1);
      refreshInbox();
    },
    [canUseMessaging, persistDraft, refreshInbox, realtimeAccount],
  );

  const toggleInbox = useCallback(() => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    if (!canUseMessaging) return;
    setIsOpen(true);
    setRefreshEpoch((n) => n + 1);
  }, [canUseMessaging, isOpen]);

  const setDraft = useCallback(
    (value: string) => {
      if (!selectedId) return;
      persistDraft(selectedId, value);
    },
    [persistDraft, selectedId],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      if (!selectedId) return false;
      if (isHallOwner && !canAccessMessaging(selectedHallAccess)) return false;
      persistDraft(selectedId, "");
      const sent = await sendThreadMessage(text, currentUserId, displayName || "");
      if (sent) {
        applyPreview(selectedId, text.trim(), new Date().toISOString(), false);
      } else {
        restoreDraft(selectedId, text);
      }
      return sent;
    },
    [
      applyPreview,
      currentUserId,
      displayName,
      isHallOwner,
      persistDraft,
      restoreDraft,
      selectedHallAccess,
      selectedId,
      sendThreadMessage,
    ],
  );

  const sendAttachment = useCallback(
    async (file: File, text: string) => {
      if (!selectedId) return false;
      if (isHallOwner && !canAccessMessaging(selectedHallAccess)) return false;
      persistDraft(selectedId, "");
      const sent = await sendThreadAttachment(file, text, currentUserId, displayName || "");
      if (sent) {
        applyPreview(
          selectedId,
          text.trim(),
          new Date().toISOString(),
          false,
          true,
        );
      } else {
        restoreDraft(selectedId, text);
      }
      return sent;
    },
    [
      applyPreview,
      currentUserId,
      displayName,
      isHallOwner,
      persistDraft,
      restoreDraft,
      selectedHallAccess,
      selectedId,
      sendThreadAttachment,
    ],
  );

  const retrySend = useCallback(
    (messageId: string) => {
      void retryThreadSend(messageId);
    },
    [retryThreadSend],
  );

  const value = useMemo<MessagesInboxContextValue>(
    () => ({
      isOpen,
      selectedId,
      refreshEpoch,
      canUseMessaging,
      currentUserId,
      inboxStatus: inbox.status,
      conversations: inbox.conversations,
      inboxError: inbox.error,
      pagination: { hasMore: inbox.hasMore, loading: inbox.loadingMore, error: inbox.loadMoreError, totalCount: inbox.totalCount, onLoadMore: inbox.loadMore },
      retryInbox: inbox.retry,
      refreshInbox,
      ensureConversation,
      threadStatus: threadState.status,
      thread: threadState.thread,
      threadError: threadState.error,
      retryThread: threadState.retry,
      draft: draftFor(selectedId),
      setDraft,
      sendMessage,
      sendAttachment,
      retrySend,
      openInbox,
      closeInbox,
      toggleInbox,
      selectConversation,
    }),
    [
      isOpen,
      selectedId,
      refreshEpoch,
      canUseMessaging,
      currentUserId,
      inbox.status,
      inbox.conversations,
      inbox.error,
      inbox.hasMore, inbox.loadingMore, inbox.loadMoreError, inbox.totalCount, inbox.loadMore,
      inbox.retry,
      refreshInbox,
      ensureConversation,
      threadState.status,
      threadState.thread,
      threadState.error,
      threadState.retry,
      draftFor,
      setDraft,
      sendMessage,
      sendAttachment,
      retrySend,
      openInbox,
      closeInbox,
      toggleInbox,
      selectConversation,
    ],
  );

  return <MessagesInboxContext.Provider value={value}>{children}</MessagesInboxContext.Provider>;
}

export function useMessagesInbox() {
  const ctx = useContext(MessagesInboxContext);
  if (!ctx) {
    throw new Error("useMessagesInbox must be used within MessagesInboxProvider");
  }
  return ctx;
}

export function useOptionalMessagesInbox() {
  return useContext(MessagesInboxContext);
}
