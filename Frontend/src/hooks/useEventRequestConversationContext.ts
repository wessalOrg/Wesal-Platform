"use client";

import { useEffect, useMemo, useState } from "react";
import { useUiLang } from "@/components/layout/LanguageProvider";
import { useAuthenticatedRequestScope } from "@/hooks/useAuthenticatedRequestScope";
import { mapEventRequestContextFromConversationDetails } from "@/lib/event-request-conversation-context";
import {
  fetchConversationDetails,
  type ConversationDetails,
} from "@/services/conversations";
import type { EventRequestConversationContext } from "@/types/event-request-conversation";

type DetailsSnapshot = {
  conversationId: string;
  accountToken: string | null;
  details: ConversationDetails | null;
};

/**
 * Resolves Event Request context from authoritative conversation details
 * (GET /conversations/{id}). Previous conversation snapshots are ignored by
 * identity until the matching details response arrives — no message metadata.
 *
 * Optional `refreshEpoch` reuses the shared inbox refresh counter (same as
 * thread reload on openInbox/toggle) without a new SignalR event or polling.
 */
export function useEventRequestConversationContext(
  conversationId: string | null | undefined,
  options?: { disabled?: boolean; refreshEpoch?: number },
): EventRequestConversationContext | null {
  const lang = useUiLang();
  const disabled = Boolean(options?.disabled) || !conversationId;
  const requestKey = conversationId?.trim() ?? "";
  const refreshEpoch = options?.refreshEpoch ?? 0;
  const { account, scope, isCurrent } = useAuthenticatedRequestScope(
    !disabled,
    requestKey,
  );
  const accountToken = account?.token ?? null;
  const [snapshot, setSnapshot] = useState<DetailsSnapshot | null>(null);

  useEffect(() => {
    if (disabled || !requestKey) return;

    let cancelled = false;
    const controller = new AbortController();
    const mounted = scope.capture();
    const ownedToken = accountToken;

    void fetchConversationDetails(requestKey, controller.signal)
      .then((next) => {
        if (cancelled || controller.signal.aborted || !mounted() || !isCurrent()) {
          return;
        }
        if (next.conversationId && next.conversationId !== requestKey) return;
        setSnapshot({
          conversationId: requestKey,
          accountToken: ownedToken,
          details: next,
        });
      })
      .catch(() => {
        if (cancelled || controller.signal.aborted || !mounted() || !isCurrent()) {
          return;
        }
        setSnapshot({
          conversationId: requestKey,
          accountToken: ownedToken,
          details: null,
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accountToken, disabled, isCurrent, refreshEpoch, requestKey, scope]);

  return useMemo(() => {
    if (disabled || !requestKey) return null;
    if (
      !snapshot ||
      snapshot.conversationId !== requestKey ||
      snapshot.accountToken !== accountToken
    ) {
      return null;
    }
    if (!snapshot.details) return null;
    return mapEventRequestContextFromConversationDetails(
      snapshot.details,
      requestKey,
      lang,
    );
  }, [accountToken, disabled, lang, requestKey, snapshot]);
}
