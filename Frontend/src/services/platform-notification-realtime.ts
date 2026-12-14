import { HubConnection, HubConnectionBuilder } from "@microsoft/signalr";
import { apiOrigin } from "@/lib/api";
import { realtimeLogger } from "@/lib/realtime-logger";
import {
  isCurrentNotificationAccount,
  readNotificationAccount,
  subscribeNotificationAccount,
  type NotificationAccount,
} from "@/lib/notification-account";
import { mapServerNotification } from "@/lib/platform-notification-mapper";
import { pushPlatformNotification } from "@/lib/platform-notifications-store";
import { isEventRequestNotificationKind } from "@/lib/event-request-notification";
import { currentNotificationRequests } from "@/lib/notification-requests";
import { getStoredAuth } from "@/lib/auth-storage";
import { roleFromAccountSignals } from "@/lib/account-role";

/** Shape of the backend `NotificationEvent` (already localized for the recipient). */
type ServerNotificationEvent = {
  // No notification/message ID is provided by this contract. Do not deduplicate
  // independent events by entity or time, or guess a corresponding REST row.
  kind?: string;
  language?: string;
  title?: string;
  body?: string;
  actionLabel?: string | null;
  actionTarget?: string | null;
  targetId?: string | null;
  occurredAt?: string;
  conversationId?: string | null;
  senderName?: string | null;
  senderAvatarUrl?: string | null;
  messagePreview?: string | null;
  messageCount?: number | null;
};

/**
 * Converts one server notification into local UX.
 *
 * `NotificationEvent` has no durable notification ID. Fabricating feed rows and later
 * pruning them when *any* new REST GUID arrives can delete unrelated temporary
 * notifications. REST owns persisted inbox identity for every hub kind (same as Event
 * Request). Toast may preview copy without writing a feed identity.
 */
export function applyServerNotification(raw: unknown, account = readNotificationAccount()): void {
  if (!isCurrentNotificationAccount(account) || !raw || typeof raw !== "object") return;
  const event = raw as ServerNotificationEvent & Record<string, unknown>;
  // If no inbox consumer is mounted yet, its initial hydration retrieves durable rows.
  void currentNotificationRequests(account)?.refreshEventRequests();
  if (isEventRequestNotificationKind(event.kind)) return;

  const user = getStoredAuth()?.user;
  const mapped = mapServerNotification({
    kind: event.kind,
    title: event.title,
    body: event.body,
    actionLabel: event.actionLabel,
    actionTarget: event.actionTarget,
    targetId: event.targetId,
    conversationId:
      (typeof event.conversationId === "string" && event.conversationId) ||
      (typeof event.ConversationId === "string" ? event.ConversationId : null),
    senderName:
      (typeof event.senderName === "string" && event.senderName) ||
      (typeof event.SenderName === "string" ? event.SenderName : null),
    senderAvatarUrl:
      (typeof event.senderAvatarUrl === "string" && event.senderAvatarUrl) ||
      (typeof event.SenderAvatarUrl === "string" ? event.SenderAvatarUrl : null),
    messagePreview:
      (typeof event.messagePreview === "string" && event.messagePreview) ||
      (typeof event.MessagePreview === "string" ? event.MessagePreview : null),
    messageCount:
      typeof event.messageCount === "number"
        ? event.messageCount
        : typeof event.MessageCount === "number"
          ? event.MessageCount
          : null,
  }, roleFromAccountSignals(user?.role, user?.accountType));
  if (!mapped) return;
  // §13.5 — live MessageNotificationBanner owns the popup for new messages.
  if (mapped.type === "new_message") return;

  pushPlatformNotification({
    occurredAt: typeof event.occurredAt === "string" ? event.occurredAt : undefined,
    type: mapped.type,
    audience: mapped.audience,
    title: mapped.title,
    body: mapped.body,
    actionLabel: mapped.actionLabel,
    action_url: mapped.action_url,
    metadata: mapped.metadata,
    tone: mapped.tone,
    toast: true,
    // Do not invent a feed row: SignalR cannot name the persisted twin.
    persistFeed: false,
  }, account);
}

const HUB_EVENT = "NotificationReceived";

type NotificationHub = {
  account: NotificationAccount;
  connection: HubConnection;
  subscribers: number;
  active: boolean;
  unsubscribe: () => void;
};
let currentHub: NotificationHub | null = null;

function hubUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_NOTIFICATIONS_HUB_URL?.trim();
  return explicit || `${apiOrigin()}/hubs/notifications`;
}

async function joinGroup(hub: HubConnection) {
  await hub.invoke("JoinNotificationsGroup").catch(() => undefined);
}

function isAuthenticationRejection(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = "statusCode" in error ? error.statusCode : undefined;
  if (status === 401 || status === 403) return true;
  // SignalR 10 wraps negotiation HttpErrors and drops statusCode. Only accept
  // its typed wrapper and the HttpError status suffix, never arbitrary digits.
  return error instanceof Error && "errorType" in error &&
    error.errorType === "FailedToNegotiateWithServerError" &&
    /: Status code '(401|403)'$/.test(error.message);
}

function stopHub(record: NotificationHub) {
  if (!record.active) return;
  record.active = false;
  record.unsubscribe();
  if (currentHub === record) currentHub = null;
  void record.connection.stop().catch(() => undefined);
}

function startHub(account: NotificationAccount): NotificationHub {
  const connection = new HubConnectionBuilder()
    .withUrl(hubUrl(), { accessTokenFactory: () =>
      isCurrentNotificationAccount(account) ? account.token : "" })
    .withAutomaticReconnect()
    .configureLogging(realtimeLogger)
    .build();
  const record: NotificationHub = { account, connection, subscribers: 0, active: true, unsubscribe: () => undefined };
  currentHub = record;
  const valid = () => record.active && currentHub === record && isCurrentNotificationAccount(account);
  const unsubscribeAccount = subscribeNotificationAccount(() => {
    if (!isCurrentNotificationAccount(account)) stopHub(record);
  });
  let starting = false;
  let connected = false;
  let failures = 0;
  let denied = false;
  let lastAttempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const reconcile = () => {
    if (!valid()) return;
    const entry = currentNotificationRequests(account);
    if (entry) void entry.refreshList(true).then(() => {
      if (valid()) return entry.refreshUnread();
    }).catch(() => undefined);
  };
  const schedule = (delay: number) => {
    if (!valid() || !record.subscribers || starting || connected || denied || retryTimer !== null) return;
    retryTimer = setTimeout(() => { retryTimer = null; attempt(); }, delay);
  };
  const attempt = () => {
    if (!valid() || !record.subscribers || starting || connected || denied) return;
    if (navigator.onLine === false) { failures = Math.max(1, failures); return; }
    starting = true;
    lastAttempt = Date.now();
    const recovering = failures > 0;
    void Promise.resolve().then(() => valid() ? connection.start() : undefined).then(async () => {
      if (!valid()) { await connection.stop(); return; }
      connected = true;
      failures = 0;
      await joinGroup(connection);
      if (recovering) reconcile();
    }).catch((error: unknown) => {
      if (!valid()) return;
      denied = isAuthenticationRejection(error);
      failures += 1;
    }).finally(() => {
      starting = false;
      // Six automatic retries, capped at 30s. After exhaustion, a genuine resume
      // signal may request another attempt; there is no endless polling loop.
      if (failures > 0 && failures <= 6) schedule(Math.min(1000 * 2 ** (failures - 1), 30_000));
    });
  };
  const resume = () => {
    if (document.visibilityState !== "visible" || navigator.onLine === false || !failures) return;
    const cooldown = Math.min(1000 * 2 ** (failures - 1), 30_000);
    schedule(Math.max(1000, lastAttempt + cooldown - Date.now()));
  };
  window.addEventListener("online", resume);
  window.addEventListener("focus", resume);
  document.addEventListener("visibilitychange", resume);
  record.unsubscribe = () => {
    unsubscribeAccount();
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
    window.removeEventListener("online", resume);
    window.removeEventListener("focus", resume);
    document.removeEventListener("visibilitychange", resume);
  };
  connection.on(HUB_EVENT, (raw: unknown) => {
    if (valid()) applyServerNotification(raw, account);
  });
  connection.onreconnected(() => {
    if (valid()) void joinGroup(connection).then(reconcile);
  });
  // The first subscriber is attached before this microtask runs.
  queueMicrotask(attempt);
  return record;
}

/**
 * Connects to the backend notifications hub for the signed-in user and mirrors every pushed
 * notification into the local notification feed. Returns an unsubscribe function.
 */
export function subscribePlatformNotificationRealtime(): () => void {
  const account = readNotificationAccount();
  if (!account || account.token.startsWith("stub-")) return () => undefined;
  if (currentHub && currentHub.account !== account) stopHub(currentHub);
  const record = currentHub ?? startHub(account);
  record.subscribers += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    record.subscribers -= 1;
    if (record.subscribers === 0) stopHub(record);
  };
}
