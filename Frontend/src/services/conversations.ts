import api from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { isProfessionalRole, resolveSessionRole } from "@/lib/account-role";
import { isAdminAccountConversation } from "@/lib/admin-account-conversation";
import { getStoredAuth } from "@/lib/auth-storage";
import { readLocalSession } from "@/lib/local-session";
import { getAccessToken } from "@/lib/auth-token";
import { conversationTimeValue, mapInboxItemDto, mapSendMessageDto, mapThreadDto, unwrapConversationList } from "@/lib/conversation-mapper";
import { isDemoModeEnabled } from "@/lib/demo-mode";
import { t } from "@/i18n";
import {
  mockCreateHallConversation,
  mockFetchInbox,
  mockFetchThread,
  mockMarkConversationAsRead,
  mockSendAttachment,
  mockSendMessage,
  mockUnreadConversationCount,
} from "@/services/conversations-mock";
import type { ConversationSummary, MessageThread, ThreadMessage } from "@/types/messages";

export type { ConversationSummary, MessageThread, ThreadMessage };

/** Live JWT talks to conversation APIs. Demo stub tokens stay on the mock store (demo mode only). */
export function conversationsUseMock(): boolean {
  if (!isDemoModeEnabled()) return false;
  const token = getAccessToken();
  return !token || token.startsWith("stub-");
}

export type ConversationThread = {
  conversationId: string;
  hallId: string;
  hallName: string;
  initiatorUserId: string;
  ownerUserId: string;
  createdAt: string;
  isExisting: boolean;
  contextPostId: string | null;
  contextOfferId: string | null;
};

/** Local request ownership metadata, never serialized into the API payload. */
export type ConversationContentLink = Readonly<{
  conversationId: string;
  providerUserId: string;
  target: Readonly<{ kind: "post" | "offer"; id: string }>;
}>;
export type ConversationContentLinkTracker = (
  link: ConversationContentLink,
  request: () => Promise<unknown>,
) => void;
type ContentConversationOptions = {
  providerUserId?: string | null;
  trackLink?: ConversationContentLinkTracker;
};

function linkConversationContent(
  kind: "post" | "offer", id: string, providerUserId: string,
  conversationId: string, signal: AbortSignal | undefined,
  trackLink: ConversationContentLinkTracker | undefined,
) {
  const link: ConversationContentLink = { conversationId, providerUserId, target: { kind, id } };
  const request = () => api.post(`/${kind}s/${encodeURIComponent(id)}/conversation`, {}, { timeout: 15000, signal });
  // UI inquiry callers retain their session lifetime around this request.
  // Low-level transport callers continue to own the AbortSignal they supply.
  if (trackLink) trackLink(link, request);
  else void request().catch(() => undefined);
}

type ConversationResponse = {
  conversationId?: string;
  ConversationId?: string;
  id?: string;
  Id?: string;
  hallId?: string;
  HallId?: string;
  hallName?: string;
  HallName?: string;
  initiatorUserId?: string;
  InitiatorUserId?: string;
  ownerUserId?: string;
  OwnerUserId?: string;
  createdAt?: string;
  CreatedAt?: string;
  isExisting?: boolean;
  IsExisting?: boolean;
  kind?: string | null;
  Kind?: string | null;
  contextPostId?: string | null;
  ContextPostId?: string | null;
  contextOfferId?: string | null;
  ContextOfferId?: string | null;
  eventRequestId?: string | null;
  EventRequestId?: string | null;
  eventRequestSeekerName?: string | null;
  EventRequestSeekerName?: string | null;
  eventRequestDate?: string | null;
  EventRequestDate?: string | null;
  eventRequestType?: string | null;
  EventRequestType?: string | null;
  eventRequestTypeLabel?: string | null;
  EventRequestTypeLabel?: string | null;
  eventRequestService?: string | null;
  EventRequestService?: string | null;
};

/** Full conversation-details payload from GET /conversations/{conversationId}. */
export type ConversationDetails = ConversationThread & {
  kind: string | null;
  eventRequestId: string | null;
  eventRequestSeekerName: string | null;
  eventRequestDate: string | null;
  eventRequestType: string | null;
  eventRequestTypeLabel: string | null;
  eventRequestService: string | null;
};

function asOptionalId(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!text || text === "00000000-0000-0000-0000-000000000000") return null;
  return text;
}

function asOptionalText(value: unknown): string | null {
  if (typeof value === "string") {
    const text = value.trim();
    return text || null;
  }
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

/** DateOnly serializes as `YYYY-MM-DD`; tolerate a leading calendar day from ISO. */
function asOptionalDateOnly(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const day = trimmed.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  return null;
}

function asConversationRecord(
  data: unknown,
): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const root = data as Record<string, unknown>;
  const nested = root.data ?? root.Data ?? root.result ?? root.Result ?? root.value ?? root.Value;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as Record<string, unknown>;
  }
  return root;
}

function mapResponse(
  data: ConversationResponse | null | undefined | unknown,
  fallbackHallId = "",
): ConversationThread {
  const dto = asConversationRecord(data);
  const conversationId = String(
    dto.conversationId ?? dto.ConversationId ?? dto.id ?? dto.Id ?? "",
  ).trim();
  return {
    conversationId:
      conversationId && conversationId !== "00000000-0000-0000-0000-000000000000"
        ? conversationId
        : "",
    hallId: String(dto.hallId ?? dto.HallId ?? fallbackHallId ?? "").trim(),
    hallName:
      String(dto.hallName ?? dto.HallName ?? "").trim() ||
      (fallbackHallId ? t("common.hall") : ""),
    initiatorUserId: String(dto.initiatorUserId ?? dto.InitiatorUserId ?? ""),
    ownerUserId: String(dto.ownerUserId ?? dto.OwnerUserId ?? ""),
    createdAt: String(dto.createdAt ?? dto.CreatedAt ?? new Date().toISOString()),
    isExisting: Boolean(dto.isExisting ?? dto.IsExisting),
    contextPostId: String(dto.contextPostId ?? dto.ContextPostId ?? "").trim() || null,
    contextOfferId: String(dto.contextOfferId ?? dto.ContextOfferId ?? "").trim() || null,
  };
}

/** Maps GET /conversations/{id} ConversationResponse into FE details + ER fields. */
export function mapConversationDetailsResponse(
  data: ConversationResponse | null | undefined | unknown,
  fallbackHallId = "",
): ConversationDetails {
  const dto = asConversationRecord(data);
  const base = mapResponse(dto, fallbackHallId);
  return {
    ...base,
    kind: asOptionalText(dto.kind ?? dto.Kind),
    eventRequestId: asOptionalId(dto.eventRequestId ?? dto.EventRequestId),
    eventRequestSeekerName: asOptionalText(
      dto.eventRequestSeekerName ?? dto.EventRequestSeekerName,
    ),
    eventRequestDate: asOptionalDateOnly(
      dto.eventRequestDate ?? dto.EventRequestDate,
    ),
    eventRequestType: asOptionalText(dto.eventRequestType ?? dto.EventRequestType),
    eventRequestTypeLabel: asOptionalText(
      dto.eventRequestTypeLabel ?? dto.EventRequestTypeLabel,
    ),
    eventRequestService: asOptionalText(
      dto.eventRequestService ?? dto.EventRequestService,
    ),
  };
}

/**
 * Authoritative conversation details including Event Request context fields.
 * GET /api/v1/conversations/{conversationId} → ConversationResponse.
 */
export async function fetchConversationDetails(
  conversationId: string,
  signal?: AbortSignal,
): Promise<ConversationDetails> {
  const id = conversationId.trim();
  if (!id) {
    throw new ApiError(t("errors.conversation.missing"), 400);
  }
  if (conversationsUseMock()) {
    return {
      conversationId: id,
      hallId: "",
      hallName: "",
      initiatorUserId: "",
      ownerUserId: "",
      createdAt: new Date().toISOString(),
      isExisting: true,
      contextPostId: null,
      contextOfferId: null,
      kind: "CustomerProvider",
      eventRequestId: null,
      eventRequestSeekerName: null,
      eventRequestDate: null,
      eventRequestType: null,
      eventRequestTypeLabel: null,
      eventRequestService: null,
    };
  }
  const { data } = await api.get<ConversationResponse>(
    `/conversations/${encodeURIComponent(id)}`,
    { timeout: 8000, signal },
  );
  const details = mapConversationDetailsResponse(data);
  if (!details.conversationId) {
    throw new ApiError(t("errors.thread.load"), 502);
  }
  return details;
}

export async function createHallConversation(hallId: string): Promise<ConversationThread> {
  if (conversationsUseMock()) {
    return mockCreateHallConversation(hallId);
  }
  const { data } = await api.post<ConversationResponse>(
    `/halls/${hallId}/conversations`,
    undefined,
    { timeout: 8000 },
  );
  const thread = mapResponse(data, hallId);
  if (!thread.conversationId) {
    throw new ApiError(t("errors.conversation.create"), 500);
  }
  return thread;
}

/**
 * Customer ↔ approved professional thread
 * (`POST /professionals/{providerUserId}/conversations`, ConversationKind.CustomerProvider).
 * Idempotent — reuses an existing pair when present. Not AdminAccount.
 */
export async function createProfessionalConversation(
  providerUserId: string,
  signal?: AbortSignal,
): Promise<ConversationThread> {
  if (conversationsUseMock()) {
    return {
      conversationId: `demo-professional-${providerUserId}`,
      hallId: "",
      hallName: t("professionals.contact.threadFallback"),
      initiatorUserId: "",
      ownerUserId: providerUserId,
      createdAt: new Date().toISOString(),
      isExisting: true,
      contextPostId: null,
      contextOfferId: null,
    };
  }
  try {
    const { data } = await api.post<ConversationResponse>(
      `/professionals/${encodeURIComponent(providerUserId)}/conversations`,
      {},
      { timeout: 15000, signal },
    );
    const thread = mapResponse(data, "");
    if (!thread.conversationId) {
      throw new ApiError(t("errors.conversation.create"), 500);
    }
    return thread;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(t("errors.conversation.create"), 0);
  }
}

/**
 * Hall owner "Contact Admin": resolves (and creates when missing) the owner ↔ Admin thread
 * for one of the owner's halls. Idempotent on the backend.
 */
export async function contactAdminForHall(hallId: string): Promise<ConversationThread> {
  if (conversationsUseMock()) {
    return mockCreateHallConversation(hallId);
  }
  const { data } = await api.post<ConversationResponse>(
    `/halls/${encodeURIComponent(hallId)}/conversations/contact-admin`,
    undefined,
    { timeout: 8000 },
  );
  const thread = mapResponse(data, hallId);
  if (!thread.conversationId) {
    throw new ApiError(t("errors.conversation.create"), 500);
  }
  return thread;
}

function threadFromAdminSummary(
  summary: ConversationSummary,
  isExisting = true,
): ConversationThread {
  return {
    conversationId: summary.conversationId,
    hallId: "",
    hallName: "",
    initiatorUserId: "",
    ownerUserId: "",
    createdAt: summary.createdAt || new Date().toISOString(),
    isExisting,
    contextPostId: null,
    contextOfferId: null,
  };
}

/**
 * EventCoordinator / Photographer ↔ Admin account thread
 * (`POST /conversations/contact-admin-account`, ConversationKind.AdminAccount).
 * Idempotent on the backend — reuses an existing AdminAccount conversation.
 */
export async function contactAdminAccount(): Promise<ConversationThread> {
  if (conversationsUseMock()) {
    return {
      conversationId: "demo-admin-account",
      hallId: "",
      hallName: "",
      initiatorUserId: "",
      ownerUserId: "",
      createdAt: new Date().toISOString(),
      isExisting: true,
      contextPostId: null,
      contextOfferId: null,
    };
  }

  try {
    const { data } = await api.post<ConversationResponse>(
      "/conversations/contact-admin-account",
      {},
      { timeout: 20000 },
    );
    const thread = mapResponse(data, "");
    if (thread.conversationId && thread.conversationId !== "00000000-0000-0000-0000-000000000000") {
      return thread;
    }
  } catch (err) {
    // Thread may already exist (or POST flaked) — recover via GET before failing the CTA.
    const existing = await fetchMyAdminAccountConversation().catch(() => null);
    if (existing?.conversationId) {
      return threadFromAdminSummary(existing, true);
    }
    throw err;
  }

  const existing = await fetchMyAdminAccountConversation().catch(() => null);
  if (existing?.conversationId) {
    return threadFromAdminSummary(existing, true);
  }
  throw new ApiError(t("errors.conversation.create"), 500);
}

/** POST /posts/{postId}/conversation — inquiry tied to a post. */
export async function startConversationFromPost(
  postId: string,
  signal?: AbortSignal,
  options?: ContentConversationOptions,
): Promise<ConversationThread> {
  signal?.throwIfAborted();
  const providerId = options?.providerUserId?.trim() || "";
  if (conversationsUseMock()) {
    return {
      conversationId: `demo-post-${postId}`,
      hallId: "",
      hallName: t("professionals.contact.threadFallback"),
      initiatorUserId: "",
      ownerUserId: providerId,
      createdAt: new Date().toISOString(),
      isExisting: true,
      contextPostId: postId,
      contextOfferId: null,
    };
  }

  // Open the page thread first when we know the publisher. The post-specific
  // endpoint only adds context; it must not block starting the chat.
  if (providerId) {
    const thread = await createProfessionalConversation(providerId, signal);
    signal?.throwIfAborted();
    linkConversationContent("post", postId, providerId, thread.conversationId, signal, options?.trackLink);
    return {
      ...thread,
      contextPostId: thread.contextPostId ?? postId,
    };
  }

  try {
    const { data } = await api.post<ConversationResponse>(
      `/posts/${encodeURIComponent(postId)}/conversation`,
      {},
      { timeout: 15000, signal },
    );
    const thread = mapResponse(data);
    if (!thread.conversationId) {
      throw new ApiError(t("errors.conversation.create"), 500);
    }
    return thread;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(t("errors.conversation.create"), 0);
  }
}

/**
 * Professional ↔ Admin account thread summary (excluded from GET /conversations for non-admins).
 * Returns null when the account has never opened contact-admin-account.
 */
export async function fetchMyAdminAccountConversation(signal?: AbortSignal): Promise<ConversationSummary | null> {
  if (conversationsUseMock()) {
    return {
      conversationId: "demo-admin-account",
      kind: "AdminAccount",
      hallId: "",
      hallName: "",
      otherParticipantId: "admin",
      otherParticipantName: t("owner.messages.admin"),
      lastMessagePreview: "",
      lastMessageAt: null,
      messageCount: 0,
      unreadMessageCount: 0,
      createdAt: new Date().toISOString(),
      isUnread: false,
    };
  }
  try {
    const [{ data }, unread] = await Promise.all([
      api.get<ConversationResponse>("/conversations/admin-account", {
        timeout: 8000,
        signal,
      }),
      fetchAdminAccountUnreadCount().catch(() => 0),
    ]);
    const thread = mapResponse(data, "");
    if (!thread.conversationId) return null;
    return {
      conversationId: thread.conversationId,
      kind: "AdminAccount",
      hallId: "",
      hallName: "",
      otherParticipantId: "admin",
      otherParticipantName: t("owner.messages.admin"),
      lastMessagePreview: "",
      lastMessageAt: null,
      messageCount: 0,
      unreadMessageCount: unread,
      createdAt: thread.createdAt,
      isUnread: unread > 0,
    };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const status = error.status;
    // Only an absent thread is empty; authentication and permission failures are errors.
    if (status === 404 || status === 204) {
      return null;
    }
    throw error;
  }
}

/** POST /offers/{offerId}/conversation — inquiry tied to an offer. */
export async function startConversationFromOffer(
  offerId: string,
  signal?: AbortSignal,
  options?: ContentConversationOptions,
): Promise<ConversationThread> {
  signal?.throwIfAborted();
  const providerId = options?.providerUserId?.trim() || "";
  if (conversationsUseMock()) {
    return {
      conversationId: `demo-offer-${offerId}`,
      hallId: "",
      hallName: t("professionals.contact.threadFallback"),
      initiatorUserId: "",
      ownerUserId: providerId,
      createdAt: new Date().toISOString(),
      isExisting: true,
      contextPostId: null,
      contextOfferId: offerId,
    };
  }

  // Same strategy as posts: open the page owner thread first.
  if (providerId) {
    const thread = await createProfessionalConversation(providerId, signal);
    signal?.throwIfAborted();
    linkConversationContent("offer", offerId, providerId, thread.conversationId, signal, options?.trackLink);
    return {
      ...thread,
      contextOfferId: thread.contextOfferId ?? offerId,
    };
  }

  try {
    const { data } = await api.post<ConversationResponse>(
      `/offers/${encodeURIComponent(offerId)}/conversation`,
      {},
      { timeout: 15000, signal },
    );
    const thread = mapResponse(data);
    if (!thread.conversationId) {
      throw new ApiError(t("errors.conversation.create"), 500);
    }
    return thread;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(t("errors.conversation.create"), 0);
  }
}

function mapInboxItem(data: unknown): ConversationSummary | null {
  return mapInboxItemDto(data);
}

function currentUserIsProfessional(): boolean {
  const stored = getStoredAuth()?.user;
  return isProfessionalRole(
    resolveSessionRole(readLocalSession()?.role, stored?.role, stored?.accountType),
  );
}

function readUnreadCountPayload(data: unknown): number {
  const root =
    data && typeof data === "object"
      ? (data as { unreadCount?: unknown; UnreadCount?: unknown })
      : null;
  const count = root?.unreadCount ?? root?.UnreadCount;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
    throw new ApiError(t("errors.inbox.load"), 502);
  }
  return count;
}

export type ProfessionalConversationPage = {
  items: ConversationSummary[];
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

/** Customer pages only; the professional's AdminAccount thread has its own endpoint. */
export async function fetchProfessionalConversationPage(page = 1, signal?: AbortSignal): Promise<ProfessionalConversationPage> {
  const pageSize = 100;
  if (conversationsUseMock()) {
    const all = (await mockFetchInbox()).filter(item => !isAdminAccountConversation(item));
    const totalPages = Math.ceil(all.length / pageSize);
    return { items: all.slice((page - 1) * pageSize, page * pageSize), pageNumber: page, pageSize,
      totalCount: all.length, totalPages, hasPreviousPage: page > 1, hasNextPage: page < totalPages };
  }
  const { data } = await api.get<unknown>("/professional/conversations", { params: { page, pageSize }, signal, timeout: 8000 });
  const dto = data && typeof data === "object" ? data as Record<string, unknown> : {};
  if (!Array.isArray(dto.items) || !Number.isInteger(dto.pageNumber) || Number(dto.pageNumber) < 1 ||
      !Number.isInteger(dto.pageSize) || Number(dto.pageSize) < 1 ||
      !Number.isInteger(dto.totalCount) || Number(dto.totalCount) < 0 ||
      !Number.isInteger(dto.totalPages) || Number(dto.totalPages) < 0 ||
      typeof dto.hasNextPage !== "boolean" || typeof dto.hasPreviousPage !== "boolean") {
    throw new ApiError(t("errors.inbox.load"), 502);
  }
  return {
    items: dto.items.map(mapInboxItem).filter((item): item is ConversationSummary => Boolean(item))
      .map(item => item.kind ? item : { ...item, kind: isAdminAccountConversation(item) ? "AdminAccount" : "CustomerProvider" }),
    pageNumber: Number(dto.pageNumber), pageSize: Number(dto.pageSize), totalCount: Number(dto.totalCount),
    totalPages: Number(dto.totalPages), hasPreviousPage: dto.hasPreviousPage, hasNextPage: dto.hasNextPage,
  };
}

/** Compatibility for single-list callers (e.g. locating the separate admin thread). */
async function fetchProfessionalConversations(): Promise<ConversationSummary[]> {
  return (await fetchProfessionalConversationPage()).items;
}

/**
 * Professional ↔ admin account thread (may 404 when not created yet).
 * ConversationResponse is not an inbox DTO — always map via fetchMyAdminAccountConversation.
 */
async function fetchAdminAccountConversation(): Promise<ConversationSummary | null> {
  return fetchMyAdminAccountConversation();
}

/** Local inbox row used right after POST /conversations/contact-admin-account. */
export function buildAdminAccountSummary(
  conversationId: string,
  createdAt?: string | null,
): ConversationSummary {
  const at = createdAt?.trim() || new Date().toISOString();
  return {
    conversationId,
    kind: "AdminAccount",
    hallId: "",
    hallName: "",
    otherParticipantId: "admin",
    otherParticipantName: t("owner.messages.admin"),
    lastMessagePreview: "",
    lastMessageAt: null,
    messageCount: 0,
    unreadMessageCount: 0,
    createdAt: at,
    isUnread: false,
  };
}

async function fetchProfessionalUnreadCount(signal?: AbortSignal): Promise<number> {
  if (conversationsUseMock()) return mockUnreadConversationCount();
  const { data } = await api.get<unknown>("/professional/conversations/unread-count", {
    timeout: 8000,
    signal,
  });
  return readUnreadCountPayload(data);
}

async function fetchAdminAccountUnreadCount(signal?: AbortSignal): Promise<number> {
  if (conversationsUseMock()) return 0;
  try {
    const { data } = await api.get<unknown>("/conversations/admin-account/unread-count", {
      timeout: 8000,
      signal,
    });
    return readUnreadCountPayload(data);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return 0;
    throw err;
  }
}

async function fetchProfessionalInboxMerged(): Promise<ConversationSummary[]> {
  const [customersResult, adminResult] = await Promise.allSettled([
    fetchProfessionalConversations(),
    fetchAdminAccountConversation(),
  ]);
  const admin = adminResult.status === "fulfilled" ? adminResult.value : null;
  // A working Admin thread must remain accessible when the customer inbox fails.
  // If neither source provides usable data, preserve the error instead of showing empty.
  if (customersResult.status === "rejected" && !admin) {
    throw customersResult.reason;
  }
  const customers = customersResult.status === "fulfilled" ? customersResult.value : [];
  const merged = admin
    ? [admin, ...customers.filter((item) => item.conversationId !== admin.conversationId)]
    : customers;
  return [...merged].sort(
    (left, right) =>
      conversationTimeValue(right.lastMessageAt ?? right.createdAt) -
      conversationTimeValue(left.lastMessageAt ?? left.createdAt),
  );
}

export async function fetchInboxConversations(signal?: AbortSignal): Promise<ConversationSummary[]> {
  if (conversationsUseMock()) return mockFetchInbox();
  if (currentUserIsProfessional()) {
    return fetchProfessionalInboxMerged();
  }
  const { data } = await api.get<unknown>("/conversations", { timeout: 8000, signal });
  return unwrapConversationList(data)
    .map(mapInboxItem)
    .filter((item): item is ConversationSummary => Boolean(item));
}

export async function fetchConversationThread(conversationId: string, signal?: AbortSignal): Promise<MessageThread> {
  if (conversationsUseMock()) return mockFetchThread(conversationId);
  const { data } = await api.get<unknown>(`/conversations/${conversationId}/messages`, {
    timeout: 8000,
    signal,
  });
  return mapThreadDto(data, conversationId);
}

export async function sendConversationMessage(
  conversationId: string,
  content: string,
  clientRequestId: string,
  signal?: AbortSignal,
): Promise<ThreadMessage> {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new ApiError(t("errors.send.empty"), 400);
  }
  if (trimmed.length > 1000) {
    throw new ApiError(t("errors.send.tooLong"), 400);
  }
  if (conversationsUseMock()) {
    return mockSendMessage(conversationId, trimmed, clientRequestId);
  }

  const { data } = await api.post<unknown>(
    `/conversations/${conversationId}/messages`,
    { content: trimmed, clientRequestId },
    { timeout: 8000, signal },
  );
  const mapped = mapSendMessageDto(data, trimmed, clientRequestId);
  if (!mapped) {
    throw new ApiError(t("errors.send.failed"), 500);
  }
  return mapped;
}

export async function sendConversationAttachment(
  conversationId: string,
  file: File,
  content: string,
  clientRequestId: string,
  signal?: AbortSignal,
): Promise<ThreadMessage> {
  const caption = content.trim();
  if (caption.length > 1000) {
    throw new ApiError(t("errors.send.tooLong"), 400);
  }
  if (conversationsUseMock()) {
    return mockSendAttachment(conversationId, file, caption, clientRequestId);
  }

  const formData = new FormData();
  formData.append("file", file);
  if (caption) formData.append("content", caption);
  formData.append("clientRequestId", clientRequestId);

  const { data } = await api.post<unknown>(
    `/conversations/${encodeURIComponent(conversationId)}/messages/attachment`,
    formData,
    {
      timeout: 60000,
      signal,
      transformRequest: [
        (body, headers) => {
          if (typeof FormData !== "undefined" && body instanceof FormData) {
            if (headers && typeof headers === "object") {
              delete (headers as Record<string, unknown>)["Content-Type"];
            }
          }
          return body;
        },
      ],
    },
  );
  const mapped = mapSendMessageDto(data, caption, clientRequestId);
  if (!mapped) {
    throw new ApiError(t("errors.send.failed"), 500);
  }
  return { ...mapped, hasAttachment: true };
}

type ConversationErrorScope = "start" | "inbox" | "thread" | "send";

/** Existing aggregate contract; do not derive it from a paginated inbox or assume a unit. */
export async function fetchUnreadConversationCount(signal?: AbortSignal): Promise<number> {
  if (conversationsUseMock()) return mockUnreadConversationCount();
  if (currentUserIsProfessional()) {
    const [professional, admin] = await Promise.all([
      fetchProfessionalUnreadCount(signal),
      fetchAdminAccountUnreadCount(signal),
    ]);
    return professional + admin;
  }
  const { data } = await api.get<unknown>("/conversations/unread-count", { timeout: 8000, signal });
  return readUnreadCountPayload(data);
}

export async function markConversationAsRead(conversationId: string, signal?: AbortSignal): Promise<void> {
  if (conversationsUseMock()) {
    await mockMarkConversationAsRead(conversationId);
    return;
  }
  await api.post(`/conversations/${encodeURIComponent(conversationId)}/read`, undefined, {
    timeout: 8000,
    signal,
  });
}

export function conversationErrorMessage(
  err: unknown,
  scope: ConversationErrorScope = "start",
): string {
  const fallback =
    scope === "inbox"
      ? t("errors.inbox.load")
      : scope === "thread"
        ? t("errors.thread.load")
        : scope === "send"
          ? t("errors.send.failed")
          : t("errors.conversation.start");

  if (err instanceof ApiError) {
    if (err.status === 401) {
      return t("errors.conversation.unauthorized");
    }
    if (scope === "start" && !err.status) return fallback;
    if (err.status === 403) {
      // Contact-admin uses the same scope="start" helper; prefer the dedicated copy.
      if (scope === "start" && /coordinator|photographer|administration|admin/i.test(err.message)) {
        return t("auth.pendingAccount.contactAdminError");
      }
      return scope === "start" ? t("errors.conversation.forbidden") : t("errors.conversation.accessDenied");
    }
    if (err.status === 404) {
      if (scope === "start") {
        return err.code === "NotFound"
          ? t("errors.conversation.providerUnavailable")
          : t("errors.conversation.notFound");
      }
      return t("errors.conversation.missing");
    }
    if (scope === "send") {
      return err.message || t("errors.send.failed");
    }
    // Prefer localized fallback over raw ASP.NET titles like "An unexpected error occurred".
    if (err.status != null && err.status >= 500) {
      return fallback;
    }
    return err.message || fallback;
  }
  return fallback;
}
