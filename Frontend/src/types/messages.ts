import type { EventRequestConversationContext } from "@/types/event-request-conversation";

export type Sender = {
  senderUserId: string;
  senderName: string;
};

export type InboxStatus = "idle" | "loading" | "empty" | "ready" | "error";

export type ThreadStatus = "idle" | "loading" | "empty" | "ready" | "error";

type MessageDelivery = "sent" | "pending" | "failed";

/** Mirrors backend ConversationKind (string or numeric from API). */
export type ConversationKind = "HallBooking" | "AdminAccount" | "CustomerProvider" | string;

export type MessageContextCard = {
  contextPostId: string | null;
  contextOfferId: string | null;
  contextTitle: string | null;
  contextText: string | null;
  contextImageUrl: string | null;
  contextOwnerUserId: string | null;
  contextItemAvailable: boolean | null;
};

export type { EventRequestConversationContext };

/** Client-side intent from a successfully acknowledged content inquiry, not an API field. */
export type ContentInquiryTarget = { kind: "post" | "offer"; id: string };

export type ConversationSummary = {
  conversationId: string;
  /** Present when inbox payload includes ConversationKind (AdminAccount, etc.). */
  kind?: ConversationKind | null;
  hallId: string;
  hallName: string;
  otherParticipantId: string;
  otherParticipantName: string;
  otherParticipantAvatarUrl?: string | null;
  lastMessagePreview: string;
  lastMessageHasAttachment?: boolean;
  lastMessageAt: string | null;
  messageCount: number;
  /** Per-conversation unread count from API (`UnreadMessageCount`). */
  unreadMessageCount: number;
  createdAt: string;
  isUnread: boolean;
};

export type ThreadMessage = {
  id: string;
  clientRequestId?: string | null;
  senderUserId: string;
  senderName: string;
  content: string;
  sentAt: string;
  delivery: MessageDelivery;
  hasAttachment?: boolean;
  attachmentUrl?: string | null;
  attachmentFileName?: string | null;
  localPreviewUrl?: string | null;
  /** Client-only source for a component-owned preview; never sent to the API. */
  localPreviewFile?: File;
  /** Client-only retry feedback; never sent to the messaging API. */
  retryError?: "attachment-unavailable" | "attachment-unsupported" | "attachment-rejected";
  /**
   * Optional Event Request context when a thread message DTO embeds it.
   * Not a confirmed persistent conversation-context contract by itself.
   */
  eventRequestContext?: EventRequestConversationContext | null;
} & Partial<MessageContextCard>;

export type MessageThread = {
  conversationId: string;
  hallId: string;
  hallName: string;
  messages: ThreadMessage[];
};

export type IncomingRealtimeMessage = {
  conversationId: string;
  message: ThreadMessage;
  unreadMessageCount?: number;
  totalUnreadCount?: number;
};

export type Conversation = ConversationSummary;
export type Message = ThreadMessage;
