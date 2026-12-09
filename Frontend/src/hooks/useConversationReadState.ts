"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  readAuthenticatedAccount, serverAuthenticatedAccount, subscribeAuthenticatedAccount,
} from "@/lib/authenticated-account";
import {
  captureConversationView, confirmConversationRead, readConversationViewing,
  registerConversationView, serverConversationViewing, subscribeConversationViewing,
} from "@/lib/conversation-viewing";
import { isSameUserId } from "@/lib/current-user";
import { refreshUnreadCount } from "@/hooks/useUnreadCount";
import { markConversationAsRead } from "@/services/conversations";
import { markConversationReadOnHub } from "@/services/conversation-realtime";

/** Only the mounted, visible, ready thread owns automatic read operations. */
export function useConversationReadState(
  conversationId: string | null,
  currentUserId: string | null,
  ready: boolean,
  messageRevision: string,
  surface: "page" | "widget" = "page",
) {
  const ref = useRef<HTMLDivElement>(null);
  const account = useSyncExternalStore(subscribeAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount);
  const identity = useMemo(() => ({ account, conversationId, ready, surface, token: Symbol("conversation-view") }),
    [account, conversationId, ready, surface]);
  const token = identity.token;
  const view = useSyncExternalStore(subscribeConversationViewing, readConversationViewing, serverConversationViewing);

  useLayoutEffect(() => {
    if (!ready || !account || !conversationId || !ref.current || !isSameUserId(account.userId, currentUserId)) return;
    return registerConversationView({ token, account, conversationId, element: ref.current, surface });
  }, [account, conversationId, currentUserId, ready, surface, token]);

  useEffect(() => {
    if (view.token !== token || !view.conversationId || !view.account) return;
    const current = captureConversationView(view);
    const controller = new AbortController();
    const conversationId = view.conversationId;
    // StrictMode cleanup invalidates the first lease before it can dispatch a request.
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted || !current()) return;
      await markConversationAsRead(conversationId, controller.signal);
      if (controller.signal.aborted || !current()) return;
      confirmConversationRead(view);
      markConversationReadOnHub(conversationId, current);
      void refreshUnreadCount(view.account);
    }).catch(() => undefined);
    const invalidate = () => { if (!current()) controller.abort(); };
    const unsubscribe = subscribeConversationViewing(invalidate);
    return () => { controller.abort(); unsubscribe(); };
  }, [messageRevision, token, view]);

  return ref;
}
