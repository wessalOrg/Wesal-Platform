import { t } from "@/i18n";
import { resolveOfferMediaUrl } from "@/lib/offer-format";
import { recognizedConversationKind } from "@/lib/conversation-classification";
import { parseEventRequestConversationContext } from "@/lib/event-request-conversation-context";
import type {
  ConversationSummary,
  ContentInquiryTarget,
  MessageContextCard,
  MessageThread,
  ThreadMessage,
} from "@/types/messages";

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readIso(value: unknown, fallback = ""): string {
  const text = asText(value);
  if (!text) return fallback;
  const time = Date.parse(text);
  return Number.isNaN(time) ? fallback : text;
}

export function unwrapConversationList(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  const root = asRecord(data);
  if (!root) return [];
  const nested = root.items ?? root.Items ?? root.conversations ?? root.Conversations;
  return Array.isArray(nested) ? nested : [];
}

function readContext(dto: Record<string, unknown>): MessageContextCard {
  return {
    contextPostId: asText(dto.contextPostId ?? dto.ContextPostId) || null,
    contextOfferId: asText(dto.contextOfferId ?? dto.ContextOfferId) || null,
    contextTitle: asText(dto.contextTitle ?? dto.ContextTitle) || null,
    contextText: asText(dto.contextText ?? dto.ContextText) || null,
    contextImageUrl:
      resolveOfferMediaUrl(asText(dto.contextImageUrl ?? dto.ContextImageUrl)) || null,
    contextOwnerUserId: asText(dto.contextOwnerUserId ?? dto.ContextOwnerUserId) || null,
    contextItemAvailable: typeof (dto.contextItemAvailable ?? dto.ContextItemAvailable) === "boolean"
      ? (dto.contextItemAvailable ?? dto.ContextItemAvailable) as boolean : null,
  };
}

export function mapInboxItemDto(data: unknown): ConversationSummary | null {
  const dto = asRecord(data);
  if (!dto) return null;
  const conversationId = asText(dto.conversationId ?? dto.ConversationId ?? dto.id ?? dto.Id);
  if (!conversationId) return null;
  const hallId = asText(dto.hallId ?? dto.HallId);
  const kind = recognizedConversationKind(dto.kind ?? dto.Kind);
  const hallNameRaw = asText(dto.hallName ?? dto.HallName);
  const unreadMessageCount =
    typeof dto.unreadMessageCount === "number"
      ? dto.unreadMessageCount
      : typeof dto.UnreadMessageCount === "number"
        ? dto.UnreadMessageCount
        : 0;
  const isUnread = Boolean(dto.isUnread ?? dto.IsUnread) || unreadMessageCount > 0;
  return {
    conversationId,
    kind,
    hallId,
    // Keep empty for hall-less AdminAccount threads so UI can label them as Wesal Admin.
    hallName:
      hallNameRaw ||
      (kind === "AdminAccount" || !hallId ? "" : t("common.hall")),
    otherParticipantId: asText(dto.otherParticipantId ?? dto.OtherParticipantId),
    otherParticipantName:
      asText(dto.otherParticipantName ?? dto.OtherParticipantName) || t("common.user"),
    otherParticipantAvatarUrl:
      resolveOfferMediaUrl(
        asText(dto.otherParticipantAvatarUrl ?? dto.OtherParticipantAvatarUrl),
      ) || null,
    lastMessagePreview: asText(dto.lastMessagePreview ?? dto.LastMessagePreview),
    lastMessageHasAttachment: Boolean(
      dto.lastMessageHasAttachment ?? dto.LastMessageHasAttachment,
    ),
    lastMessageAt: readIso(dto.lastMessageAt ?? dto.LastMessageAt) || null,
    messageCount:
      typeof dto.messageCount === "number"
        ? dto.messageCount
        : typeof dto.MessageCount === "number"
          ? dto.MessageCount
          : 0,
    unreadMessageCount: Math.max(0, unreadMessageCount),
    createdAt: readIso(dto.createdAt ?? dto.CreatedAt, new Date().toISOString()),
    isUnread,
  };
}

export function contentInquiryTarget(context: Partial<MessageContextCard>): ContentInquiryTarget | null {
  const post = context.contextPostId?.trim(), offer = context.contextOfferId?.trim();
  if (Boolean(post) === Boolean(offer)) return null;
  if (post) return { kind: "post", id: post };
  return offer ? { kind: "offer", id: offer } : null;
}

export function messageContextCard(message: Partial<MessageContextCard>): MessageContextCard | null {
  if (!message.contextPostId && !message.contextOfferId && !message.contextTitle && !message.contextText && !message.contextImageUrl) return null;
  return {
    contextPostId: message.contextPostId?.trim() || null,
    contextOfferId: message.contextOfferId?.trim() || null,
    contextTitle: message.contextTitle ?? null, contextText: message.contextText ?? null,
    contextImageUrl: message.contextImageUrl ?? null, contextOwnerUserId: message.contextOwnerUserId ?? null,
    contextItemAvailable: typeof message.contextItemAvailable === "boolean" ? message.contextItemAvailable : null,
  };
}

/** Explicit intent wins. Otherwise only timestamps can establish recency across different contexts. */
export function findThreadContextCard(messages: ThreadMessage[] | null | undefined, explicit?: ContentInquiryTarget | null): MessageContextCard | null {
  const candidates = (messages ?? []).flatMap(message => {
    const context = messageContextCard(message);
    return context ? [{ context, time: Date.parse(message.sentAt) }] : [];
  }).filter(item => !explicit || (contentInquiryTarget(item.context)?.kind === explicit.kind && contentInquiryTarget(item.context)?.id === explicit.id));
  if (!candidates.length) return explicit ? {
    contextPostId: explicit.kind === "post" ? explicit.id : null,
    contextOfferId: explicit.kind === "offer" ? explicit.id : null,
    contextTitle: null, contextText: null, contextImageUrl: null, contextOwnerUserId: null, contextItemAvailable: null,
  } : null;
  const key = (context: MessageContextCard) => JSON.stringify([context.contextPostId, context.contextOfferId, context.contextTitle && !contentInquiryTarget(context) ? context.contextTitle : null]);
  const keys = new Set(candidates.map(item => key(item.context)));
  if (!explicit && keys.size > 1 && candidates.some(item => !Number.isFinite(item.time))) return null;
  const dated = candidates.filter(item => Number.isFinite(item.time));
  const latestTime = Math.max(...dated.map(item => item.time));
  const newest = dated.length ? dated.filter(item => item.time === latestTime) : candidates;
  if (!explicit && new Set(newest.map(item => key(item.context))).size > 1) return null;
  return newest[newest.length - 1].context;
}

function readAttachment(dto: Record<string, unknown>): {
  hasAttachment: boolean;
  attachmentUrl: string | null;
  attachmentFileName: string | null;
} {
  const hasAttachment = Boolean(dto.hasAttachment ?? dto.HasAttachment);
  const attachmentUrl = asText(dto.attachmentUrl ?? dto.AttachmentUrl) || null;
  const attachmentFileName =
    asText(dto.attachmentFileName ?? dto.AttachmentFileName) || null;
  return { hasAttachment, attachmentUrl, attachmentFileName };
}

export function mapThreadMessageDto(data: unknown): ThreadMessage | null {
  const dto = asRecord(data);
  if (!dto) return null;
  const id = asText(dto.id ?? dto.Id ?? dto.messageId ?? dto.MessageId);
  const content = asText(dto.content ?? dto.Content);
  const attachment = readAttachment(dto);
  const context = readContext(dto);
  const eventRequestContext = parseEventRequestConversationContext(dto);
  const hasContext = Boolean(
    context.contextPostId ||
      context.contextOfferId ||
      context.contextTitle ||
      eventRequestContext,
  );
  if (!id || (!content && !attachment.hasAttachment && !hasContext)) return null;
  return {
    id,
    senderUserId: asText(dto.senderUserId ?? dto.SenderUserId),
    senderName: asText(dto.senderName ?? dto.SenderName) || t("common.user"),
    content,
    // An invented reception timestamp cannot establish which inquiry is newest.
    sentAt: readIso(dto.sentAt ?? dto.SentAt, hasContext ? "" : new Date().toISOString()),
    delivery: "sent",
    hasAttachment: attachment.hasAttachment,
    attachmentUrl: attachment.attachmentUrl,
    attachmentFileName: attachment.attachmentFileName,
    ...context,
    eventRequestContext,
  };
}

export function mapThreadDto(data: unknown, fallbackConversationId: string): MessageThread {
  const dto = asRecord(data) ?? {};
  const messagesRaw = dto.messages ?? dto.Messages;
  const messages = Array.isArray(messagesRaw)
    ? messagesRaw
        .map(mapThreadMessageDto)
        .filter((item): item is ThreadMessage => Boolean(item))
    : [];
  const hallId = asText(dto.hallId ?? dto.HallId);
  const hallNameRaw = asText(dto.hallName ?? dto.HallName);
  return {
    conversationId:
      asText(dto.conversationId ?? dto.ConversationId) || fallbackConversationId,
    hallId,
    hallName: hallNameRaw || (hallId ? t("common.hall") : ""),
    messages,
  };
}

export function mapSendMessageDto(
  data: unknown,
  fallbackContent: string,
  clientRequestId: string,
): ThreadMessage | null {
  const dto = asRecord(data) ?? {};
  const id = asText(dto.messageId ?? dto.MessageId ?? dto.id ?? dto.Id);
  if (!id) return null;
  const attachment = readAttachment(dto);
  const context = readContext(dto);
  return {
    id,
    clientRequestId,
    senderUserId: asText(dto.senderUserId ?? dto.SenderUserId),
    senderName: asText(dto.senderName ?? dto.SenderName) || t("common.user"),
    content: asText(dto.content ?? dto.Content) || fallbackContent,
    sentAt: readIso(dto.sentAt ?? dto.SentAt, new Date().toISOString()),
    delivery: "sent",
    hasAttachment: attachment.hasAttachment,
    attachmentUrl: attachment.attachmentUrl,
    attachmentFileName: attachment.attachmentFileName,
    ...context,
  };
}

export function mapRealtimeMessageDto(data: unknown): {
  conversationId: string;
  message: ThreadMessage;
  unreadMessageCount?: number;
  totalUnreadCount?: number;
} | null {
  const dto = asRecord(data);
  if (!dto) return null;
  const conversationId = asText(dto.conversationId ?? dto.ConversationId);
  const message = mapThreadMessageDto({
    ...dto,
    id: dto.messageId ?? dto.MessageId ?? dto.id ?? dto.Id,
  });
  if (!conversationId || !message) return null;
  const unreadMessageCount =
    typeof dto.unreadMessageCount === "number"
      ? dto.unreadMessageCount
      : typeof dto.UnreadMessageCount === "number"
        ? dto.UnreadMessageCount
        : undefined;
  const totalUnreadCount =
    typeof dto.totalUnreadCount === "number"
      ? dto.totalUnreadCount
      : typeof dto.TotalUnreadCount === "number"
        ? dto.TotalUnreadCount
        : undefined;
  return { conversationId, message, unreadMessageCount, totalUnreadCount };
}

export function conversationTimeValue(iso: string | null | undefined): number {
  if (!iso) return 0;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? 0 : time;
}
