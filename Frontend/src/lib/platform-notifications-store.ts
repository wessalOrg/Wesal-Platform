import { notificationOccurrenceTime } from "@/lib/notification-timestamp";
import { t } from "@/i18n";
import { resolveNotificationActionUrl } from "@/lib/platform-notification-routes";
import { platformNotificationDedupeKey } from "@/lib/platform-notification-mapper";
import {
  isCurrentNotificationAccount,
  readNotificationAccount,
  subscribeNotificationAccount,
  type NotificationAccount,
} from "@/lib/notification-account";
import type {
  NotificationAudience,
  PlatformNotification,
  PlatformNotificationMetadata,
  PlatformNotificationTone,
  PlatformNotificationType,
} from "@/types/platform-notification";

// The legacy, unowned key is deliberately never read or migrated.
const STORAGE_KEY = "wesal-platform-notifications:v2:";
const WELCOME_SEEN_KEY = "wesal-welcome-seen";
const ACCOUNT_APPROVED_SEEN_KEY = "wesal-account-approved-seen";
const ACCOUNT_ACTIVATED_MODAL_SEEN_KEY = "wesal-account-activated-modal-seen";
const MAX_ITEMS = 40;

export const PLATFORM_NOTIFICATIONS_CHANGED = "wesal-platform-notifications-changed";
export const PLATFORM_NOTIFICATION_TOAST = "wesal-platform-notification-toast";

export type PushPlatformNotificationInput = {
  /** Existing notification identity, only when the caller actually knows it.
   * NotificationReceived has no ID: never synthesize a server identity for it.
   */
  id?: PlatformNotification["id"];
  type: PlatformNotificationType;
  audience: NotificationAudience;
  titleKey?: string;
  bodyKey?: string;
  actionLabelKey?: string;
  /** Already-localized text from the server (used when no i18n key is given). */
  title?: string;
  body?: string;
  actionLabel?: string;
  params?: Record<string, string>;
  action_url?: string;
  metadata?: PlatformNotificationMetadata;
  tone?: PlatformNotificationTone;
  toast?: boolean;
  occurredAt?: string;
  /**
   * When false, emit toast UX only and do not write a feed row. Used for hub
   * `NotificationReceived` previews: SignalR cannot authoritatively name the
   * persisted twin, so inventing then pruning feed rows risks data loss.
   */
  persistFeed?: boolean;
};

function canUseStorage() {
  return typeof window !== "undefined";
}

function notifyChanged() {
  if (!canUseStorage()) return;
  window.dispatchEvent(new Event(PLATFORM_NOTIFICATIONS_CHANGED));
}

function defaultTone(type: PlatformNotificationType): PlatformNotificationTone {
  if (
    type === "booking_accepted" ||
    type === "hall_approved" ||
    type === "booking_submitted" ||
    type === "hall_submitted" ||
    type === "account_approved" ||
    type === "offer_published" ||
    type === "account_unlocked"
  ) {
    return "success";
  }
  if (
    type === "booking_rejected" ||
    type === "hall_rejected" ||
    type === "booking_cancelled" ||
    type === "registration_rejected" ||
    type === "account_rejected" ||
    type === "post_deleted" ||
    type === "offer_deleted" ||
    type === "publishing_restricted" ||
    type === "account_locked"
  ) {
    return "danger";
  }
  if (
    type === "account_needs_edit" ||
    type === "registration_needs_changes" ||
    type === "offer_edits_saved" ||
    type === "offer_ending_soon" ||
    type === "post_edits_saved"
  ) {
    return "warning";
  }
  return "info";
}

/**
 * Serialized store contents (or "" when empty / on the server). Stable by string
 * equality, so it is safe as a `useSyncExternalStore` snapshot.
 */
export function readPlatformNotificationsSnapshot(
  account = readNotificationAccount(),
): string {
  if (!isCurrentNotificationAccount(account)) return "";
  try {
    return window.localStorage.getItem(STORAGE_KEY + encodeURIComponent(account.userId)) ?? "";
  } catch {
    return "";
  }
}

function readRaw(account = readNotificationAccount()): PlatformNotification[] {
  if (!isCurrentNotificationAccount(account)) return [];
  try {
    const raw = readPlatformNotificationsSnapshot(account);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => mapStored(item))
      .filter((item): item is PlatformNotification => Boolean(item));
  } catch {
    return [];
  }
}

function writeAll(items: PlatformNotification[], account: NotificationAccount | null) {
  if (!isCurrentNotificationAccount(account)) return;
  window.localStorage.setItem(
    STORAGE_KEY + encodeURIComponent(account.userId),
    JSON.stringify(items.slice(0, MAX_ITEMS)),
  );
}

function mapStored(value: unknown): PlatformNotification | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<PlatformNotification>;
  const id = String(item.id ?? "").trim();
  const type = item.type;
  if (!id || !type) return null;
  const metadata = (item.metadata ?? {}) as PlatformNotificationMetadata;
  const action_url = resolveNotificationActionUrl(
    type,
    metadata,
    item.action_url,
    item.audience === "owner" || item.audience === "admin" ? item.audience : "seeker",
  );
  const body = String(item.body ?? item.message ?? "");
  return {
    id,
    type,
    audience: item.audience === "owner" || item.audience === "admin" ? item.audience : "seeker",
    title: String(item.title ?? ""),
    body,
    message: body,
    action_url,
    action_label: item.action_label,
    metadata,
    is_read: Boolean(item.is_read),
    created_at: String(item.created_at ?? new Date().toISOString()),
    tone:
      item.tone === "success" || item.tone === "danger" || item.tone === "warning"
        ? item.tone
        : "info",
    titleKey: String(item.titleKey ?? ""),
    bodyKey: String(item.bodyKey ?? ""),
    actionLabelKey: item.actionLabelKey,
    params: item.params && typeof item.params === "object" ? item.params : {},
  };
}

export function hydratePlatformNotification(item: PlatformNotification): PlatformNotification {
  const params = item.params ?? {};
  const title = item.titleKey ? t(item.titleKey, params) : item.title;
  const body = item.bodyKey ? t(item.bodyKey, params) : item.body;
  const action_label = item.actionLabelKey ? t(item.actionLabelKey, params) : item.action_label;
  return {
    ...item,
    title,
    body,
    message: body,
    action_label,
    action_url: resolveNotificationActionUrl(
      item.type,
      item.metadata,
      item.action_url,
      item.audience,
    ),
  };
}

export function listPlatformNotifications(
  audience?: NotificationAudience,
  account = readNotificationAccount(),
): PlatformNotification[] {
  const items = readRaw(account).map(hydratePlatformNotification);
  if (!audience) return items;
  return items.filter((item) => item.audience === audience);
}

/** True when `id` is a server GUID (a durable inbox row) rather than a client-pushed id. */
export function isServerNotificationId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

/**
 * Reconciles the durable server inbox with what is already in the local feed.
 *
 * Server rows win for the same notification ID. Local entries without a known
 * matching ID are retained: sharing a hall, booking or conversation is not proof
 * that two notifications describe the same event. An ID-less realtime delivery
 * cannot be reliably correlated with a later REST row by this frontend contract.
 */
export function replacePlatformNotifications(
  serverItems: PlatformNotification[],
  account = readNotificationAccount(),
): void {
  if (!isCurrentNotificationAccount(account)) return;
  const local = readRaw(account);
  const serverKeys = new Set(serverItems.map(platformNotificationDedupeKey));
  const keepLocal = local.filter(
    (item) =>
      item.id.startsWith("notify-") &&
      !serverKeys.has(platformNotificationDedupeKey(item)),
  );
  const merged = [...new Map([...serverItems, ...keepLocal].map(item => [item.id, item])).values()].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  writeAll(merged, account);
  notifyChanged();
}

export function pushPlatformNotification(
  input: PushPlatformNotificationInput,
  account = readNotificationAccount(),
): PlatformNotification | null {
  if (!isCurrentNotificationAccount(account)) return null;
  const current = readRaw(account);
  const metadata = input.metadata ?? {};
  const id = input.id?.trim();
  if (id && current.some(item => item.id === id)) return null;
  const persistFeed = input.persistFeed !== false;

  const params = input.params ?? {};
  const title = input.titleKey ? t(input.titleKey, params) : (input.title ?? "");
  const body = input.bodyKey ? t(input.bodyKey, params) : (input.body ?? "");
  const action_label = input.actionLabelKey
    ? t(input.actionLabelKey, params)
    : input.actionLabel;
  const item: PlatformNotification = {
    // Toast-only hub previews still need a transient client id for the toast host;
    // they are never written into the durable feed when persistFeed is false.
    id: id || `notify-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type: input.type,
    audience: input.audience,
    title,
    body,
    message: body,
    action_url: resolveNotificationActionUrl(
      input.type,
      metadata,
      input.action_url,
      input.audience,
    ),
    action_label,
    metadata,
    is_read: false,
    created_at: notificationOccurrenceTime(input.occurredAt) ?? new Date().toISOString(),
    tone: input.tone ?? defaultTone(input.type),
    titleKey: input.titleKey ?? "",
    bodyKey: input.bodyKey ?? "",
    actionLabelKey: input.actionLabelKey,
    params,
  };

  if (persistFeed) {
    writeAll([item, ...current], account);
    notifyChanged();
  }

  if (input.toast !== false && canUseStorage()) {
    window.dispatchEvent(
      new CustomEvent(PLATFORM_NOTIFICATION_TOAST, {
        detail: { account, item: hydratePlatformNotification(item) },
      }),
    );
  }

  return hydratePlatformNotification(item);
}

export function markPlatformNotificationIdsRead(ids: ReadonlySet<string>, account = readNotificationAccount()): void {
  const next = readRaw(account).map(item => ids.has(item.id) ? { ...item, is_read: true } : item);
  writeAll(next, account);
  notifyChanged();
}

export function markPlatformNotificationRead(id: string, account = readNotificationAccount()): void {
  markPlatformNotificationIdsRead(new Set([id]), account);
}

export function markPlatformNotificationsRead(audience?: NotificationAudience, account = readNotificationAccount()): void {
  const next = readRaw(account).map((item) =>
    !audience || item.audience === audience ? { ...item, is_read: true } : item,
  );
  writeAll(next, account);
  notifyChanged();
}

function hasSeenId(storageKey: string, userId: string): boolean {
  if (!canUseStorage() || !userId.trim()) return false;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.includes(userId);
  } catch {
    return false;
  }
}

function markSeenId(storageKey: string, userId: string): void {
  if (!canUseStorage() || !userId.trim()) return;
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const ids = Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
    if (ids.includes(userId)) return;
    window.localStorage.setItem(storageKey, JSON.stringify([...ids, userId]));
  } catch {
    /* ignore quota */
  }
}

function hasSeenWelcome(userId: string): boolean {
  return hasSeenId(WELCOME_SEEN_KEY, userId);
}

/** Seeker welcome after registration (or first session if register did not fire). */
export function notifySeekerWelcome(userId?: string | null): void {
  const id = userId?.trim() || "";
  if (!id || readNotificationAccount()?.userId !== id || hasSeenWelcome(id)) return;
  markWelcomeSeen(id);
  pushPlatformNotification({
    type: "welcome",
    audience: "seeker",
    titleKey: "notify.welcome.title",
    bodyKey: "notify.welcome.body",
    tone: "info",
  });
}

function markWelcomeSeen(userId: string): void {
  markSeenId(WELCOME_SEEN_KEY, userId);
}

/** Local fallback when the durable inbox has not yet delivered the approval event. */
export function notifyProfessionalAccountApproved(userId?: string | null): void {
  const id = userId?.trim() || "";
  if (!id || readNotificationAccount()?.userId !== id || hasSeenId(ACCOUNT_APPROVED_SEEN_KEY, id)) return;
  const alreadyDelivered = readRaw().some(
    (item) => item.type === "account_approved" && item.audience === "seeker",
  );
  markSeenId(ACCOUNT_APPROVED_SEEN_KEY, id);
  if (alreadyDelivered) return;
  pushPlatformNotification({
    type: "account_approved",
    audience: "seeker",
    titleKey: "notify.accountApproved.title",
    bodyKey: "notify.accountApproved.body",
    tone: "success",
    toast: false,
  });
}

export function hasSeenAccountActivatedModal(userId: string): boolean {
  return hasSeenId(ACCOUNT_ACTIVATED_MODAL_SEEN_KEY, userId);
}

export function markAccountActivatedModalSeen(userId: string): void {
  markSeenId(ACCOUNT_ACTIVATED_MODAL_SEEN_KEY, userId);
}

export function subscribePlatformNotifications(listener: () => void): () => void {
  if (!canUseStorage()) return () => undefined;
  const unsubscribeAccount = subscribeNotificationAccount(listener);
  window.addEventListener(PLATFORM_NOTIFICATIONS_CHANGED, listener);
  window.addEventListener("storage", listener);
  return () => {
    unsubscribeAccount();
    window.removeEventListener(PLATFORM_NOTIFICATIONS_CHANGED, listener);
    window.removeEventListener("storage", listener);
  };
}
