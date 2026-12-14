"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useUserIdentity } from "@/hooks/useUserIdentity";
import { useRequestScope } from "@/hooks/useRequestScope";
import {
  isCurrentNotificationAccount,
  readNotificationAccount,
  serverNotificationAccount,
  subscribeNotificationAccount,
} from "@/lib/notification-account";
import { currentNotificationRequests, retainNotificationRequests, readNotificationRequests,
  subscribeNotificationRequests, serverNotificationRequests, orderNotifications } from "@/lib/notification-requests";
import { platformNotificationDedupeKey } from "@/lib/platform-notification-mapper";
import { canReceiveEventRequestNotification } from "@/lib/event-request-notification";
import {
  isServerNotificationId,
  listPlatformNotifications,
  markPlatformNotificationRead,
  markPlatformNotificationsRead,
  readPlatformNotificationsSnapshot,
  subscribePlatformNotifications,
} from "@/lib/platform-notifications-store";
import { resolveNotificationActionUrl } from "@/lib/platform-notification-routes";
import { notificationsUseMock } from "@/services/notifications";
import type {
  NotificationAudience,
  PlatformNotification,
} from "@/types/platform-notification";

/**
 * Maps the signed-in identity to the FE notification inbox channel.
 * Only Admin → "admin" and HallOwner → "owner". Photographer, EventCoordinator,
 * and RegisteredUser intentionally share "seeker" (profile notifications surface).
 */
function audienceFromIdentity(identity: {
  isAdmin: boolean;
  isHallOwner: boolean;
}): NotificationAudience {
  if (identity.isAdmin) return "admin";
  if (identity.isHallOwner) return "owner";
  return "seeker";
}

export function useNotifications(audienceOverride?: NotificationAudience) {
  const identity = useUserIdentity();
  const router = useRouter();
  const scope = useRequestScope();
  const account = useSyncExternalStore(
    subscribeNotificationAccount, readNotificationAccount, serverNotificationAccount,
  );
  const audience = audienceOverride ?? audienceFromIdentity(identity);
  const navigation = useRef<{ href: string; from: string } | null>(null);
  useLayoutEffect(() => { navigation.current = null; }, [account]);
  useEffect(() => {
    const reset = () => { navigation.current = null; };
    window.addEventListener("popstate", reset);
    return () => window.removeEventListener("popstate", reset);
  }, []);
  // Subscribe to the localStorage-backed store; the serialized snapshot changes
  // whenever notifications are pushed / marked read (same tab or another tab).
  const readSnapshot = useCallback(() => readPlatformNotificationsSnapshot(account), [account]);
  const snapshot = useSyncExternalStore(
    subscribePlatformNotifications,
    readSnapshot,
    () => "",
  );
  const readRequests = useCallback(() => readNotificationRequests(account), [account]);
  const request = useSyncExternalStore(subscribeNotificationRequests, readRequests, serverNotificationRequests);

  const items = useMemo(() => {
    const local = snapshot ? listPlatformNotifications(audience, account).map(item => request.readAllPending ? { ...item, is_read: true } : item) : [];
    const allowed = (item: PlatformNotification) => canReceiveEventRequestNotification(item.type, identity.role);
    if (!request.page) return local.filter(allowed);
    const server = request.items.filter(item => item.audience === audience && allowed(item));
    const keys = new Set(server.map(platformNotificationDedupeKey));
    return orderNotifications([...server, ...local.filter(item => allowed(item) && item.id.startsWith("notify-") &&
      !keys.has(platformNotificationDedupeKey(item)))]);
  }, [account, audience, identity.role, request, snapshot]);

  const localUnreadCount = useMemo(
    () => items.filter((item) => !item.is_read).length,
    [items],
  );
  const serverUnreadCount = request.unreadCount;
  const unreadCount =
    serverUnreadCount != null && serverUnreadCount >= 0
      ? serverUnreadCount
      : localUnreadCount;

  useEffect(() => {
    if (!account || account.token.startsWith("stub-") || notificationsUseMock()) return;
    const { entry, release } = retainNotificationRequests(account);
    void entry.refreshList().then(async () => {
      if (entry.current()) await entry.refreshUnread();
    });
    return release;
  }, [account]);

  const markRead = useCallback((id: string) => {
    if (!scope.isActive() || !isCurrentNotificationAccount(account)) return;
    const item = items.find((item) => item.id === id);
    if (!item || item.is_read) return;
    const entry = currentNotificationRequests(account);
    if (isServerNotificationId(id) && entry) {
      void entry.markRead(id);
    } else {
      markPlatformNotificationRead(id, account);
    }
  }, [account, items, scope]);

  const markAllRead = useCallback(() => {
    if (!scope.isActive() || !isCurrentNotificationAccount(account)) return;
    const entry = currentNotificationRequests(account);
    if (entry) {
      void entry.markRead(undefined, audience);
    } else {
      markPlatformNotificationsRead(audience, account);
    }
  }, [account, audience, scope]);

  const openNotification = useCallback(
    (item: PlatformNotification) => {
      if (!scope.isActive() || !isCurrentNotificationAccount(account) ||
        !items.some((current) => current.id === item.id)) return;
      markRead(item.id);
      const href = resolveNotificationActionUrl(
        item.type,
        item.metadata,
        item.action_url,
        item.audience,
        identity.role,
      );
      if (!href || !isCurrentNotificationAccount(account)) return;
      if (item.type === "new_message") {
        const from = window.location.pathname + window.location.search;
        if (from === href || (navigation.current?.href === href && navigation.current.from === from)) return;
        navigation.current = { href, from };
      }
      router.push(href);
    },
    [account, items, markRead, router, scope, identity.role],
  );

  const loadMore = useCallback(() => {
    if (scope.isActive() && isCurrentNotificationAccount(account)) void currentNotificationRequests(account)?.loadMore();
  }, [account, scope]);
  const retry = useCallback(() => {
    if (scope.isActive() && isCurrentNotificationAccount(account)) void currentNotificationRequests(account)?.retry();
  }, [account, scope]);

  return {
    account,
    audience,
    items,
    unreadCount,
    hasUnread: unreadCount > 0,
    markRead,
    markAllRead,
    openNotification,
    totalCount: request.totalCount,
    hasMore: request.hasMore,
    loading: Boolean(account && !account.token.startsWith("stub-") && (!request.page && !request.error || request.loading)),
    error: request.error,
    readError: request.readError ?? null,
    dismissReadError: () => { if (scope.isActive() && isCurrentNotificationAccount(account)) currentNotificationRequests(account)?.dismissReadError(); },
    retryRead: () => { if (request.readError && scope.isActive() && isCurrentNotificationAccount(account)) void currentNotificationRequests(account)?.retryRead(request.readError); },
    loadMore,
    retry,
  };
}
