"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { useAccountAccess } from "@/hooks/useAccountAccess";
import {
  readAuthenticatedAccount, serverAuthenticatedAccount, subscribeAuthenticatedAccount,
  type AuthenticatedAccount,
} from "@/lib/authenticated-account";
import {
  applyAccountUnreadCount, readUnreadCounter, refreshAccountUnreadCount, retainUnreadCounter,
  serverUnreadCounter, subscribeUnreadCounter, type UnreadCounterKind,
} from "@/lib/conversation-unread-store";
import { createRequestScope } from "@/lib/request-scope";
import { useT } from "@/i18n";

type UseUnreadCountOptions = { pollInterval?: number };
const DEFAULT_POLL_MS = 30_000;

/** Refresh only the initiating continuous login, including after a confirmed read. */
export function refreshUnreadCount(account: AuthenticatedAccount | null = readAuthenticatedAccount()): Promise<void> {
  return refreshAccountUnreadCount(account);
}

/** Compatibility for a known complete aggregate; raw category-specific hub totals are not suitable. */
export function applyUnreadCount(count: number, account: AuthenticatedAccount | null = readAuthenticatedAccount()): void {
  applyAccountUnreadCount(count, account);
}

/** Shared role-scoped REST aggregate. A false ready flag means unknown, never a confirmed zero. */
export function useUnreadCount(options?: UseUnreadCountOptions) {
  const t = useT();
  const { ready, authenticated, isProfessional } = useAccountAccess();
  const account = useSyncExternalStore(subscribeAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount);
  const enabled = Boolean(ready && authenticated && account);
  const kind: UnreadCounterKind = isProfessional ? "professional" : "general";
  const consumer = useMemo(() => ({ account, kind, enabled, ...createRequestScope() } as const), [account, kind, enabled]);
  const requestedInterval = options?.pollInterval ?? DEFAULT_POLL_MS;
  const interval = Number.isFinite(requestedInterval) && requestedInterval > 0 ? requestedInterval : DEFAULT_POLL_MS;
  useLayoutEffect(() => {
    consumer.activate();
    return () => consumer.dispose();
  }, [consumer]);
  useEffect(() => {
    const release = enabled && account ? retainUnreadCounter(account, kind, interval) : () => undefined;
    return release;
  }, [account, enabled, interval, kind]);
  const snapshot = useSyncExternalStore(subscribeUnreadCounter, readUnreadCounter, serverUnreadCounter);
  const refresh = useCallback(() => consumer.isActive() && consumer.enabled
    ? refreshAccountUnreadCount(consumer.account, consumer.kind) : Promise.resolve(), [consumer]);
  const owned = enabled && snapshot.account === account && snapshot.kind === kind;
  return {
    count: owned ? snapshot.count ?? 0 : 0,
    ready: owned && snapshot.count !== null,
    refreshing: owned && snapshot.refreshing,
    error: owned && snapshot.failed ? t("messages.unreadUnavailable") : null,
    refresh,
  };
}
