"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { useOptionalMessagesInbox } from "@/components/messages/MessagesInboxProvider";
import { conversationMessagesPath } from "@/constants/seekerDashboardNav";
import { useAuthenticatedRequestScope } from "@/hooks/useAuthenticatedRequestScope";
import { readAuthenticatedAccount } from "@/lib/authenticated-account";
import { isUnauthorizedApiError } from "@/lib/api-error";
import { setConversationContext } from "@/lib/conversation-context";
import type { ContentInquiryTarget } from "@/types/messages";
import {
  beginConversationInquiry, cancelConversationInquiry, clearConversationInquiryError,
  readConversationInquiry, serverConversationInquiry, subscribeConversationInquiry,
} from "@/lib/conversation-inquiry";
import { conversationErrorMessage, type ConversationThread, type ConversationContentLinkTracker } from "@/services/conversations";

type InquiryOptions = {
  key: string;
  request: (signal: AbortSignal, trackLink: ConversationContentLinkTracker) => Promise<ConversationThread>;
  loginHref: string;
  onOpened?: () => void;
  onNavigated?: () => void;
  draft?: string;
  context?: ContentInquiryTarget;
};

/** Shared session ownership, cancellation and navigation for professional inquiries. */
export function useConversationInquiry() {
  const router = useRouter();
  const failed = useRef<{ account: ReturnType<typeof readAuthenticatedAccount>; options: InquiryOptions; attempt: symbol } | null>(null);
  const inbox = useOptionalMessagesInbox();
  const { session, status, isLoggingOut } = useAuth();
  const enabled = status === "ready" && !isLoggingOut;
  const { account, scope, isCurrent } = useAuthenticatedRequestScope(enabled, `${session.isAuthenticated}:${session.role}`);
  const identity = useMemo(() => ({ scope, owner: Symbol("conversation-inquiry"), operations: new Set<{ cancel: () => void }>() }), [scope]);
  const owner = identity.owner;
  const snapshot = useSyncExternalStore(subscribeConversationInquiry, readConversationInquiry, serverConversationInquiry);
  useLayoutEffect(() => () => {
    failed.current = null;
    identity.operations.forEach(operation => operation.cancel());
    cancelConversationInquiry(owner);
  }, [identity, owner]);

  const run = useCallback(async ({ key, request, loginHref, onOpened, onNavigated, draft, context }: InquiryOptions) => {
    const mounted = scope.capture();
    if (!enabled || !mounted() || readAuthenticatedAccount() !== account) return null;
    if (!session.isAuthenticated) {
      router.push(loginHref);
      return null;
    }
    if (!account || !isCurrent()) return null;
    const inquiry = beginConversationInquiry(owner, account, key, () => mounted() && isCurrent(), identity.operations);
    if (!inquiry) return null;
    failed.current = null;
    try {
      const thread = await request(inquiry.signal, (link, start) => {
        if (!context || context.kind !== link.target.kind || context.id !== link.target.id || !link.conversationId) return;
        inquiry.trackLink(link, start);
      });
      if (!inquiry.current()) return null;
      onOpened?.();
      // A callback can itself unmount, log out, or initiate another inquiry.
      if (!inquiry.current()) return null;
      if (context) setConversationContext(account, thread.conversationId, context);
      if (!inquiry.current()) return null;
      if (inbox?.canUseMessaging) inbox.openInbox(thread.conversationId, draft);
      else router.push(conversationMessagesPath(session.role, { conversationId: thread.conversationId }));
      if (onNavigated && inquiry.handOff()) {
        inquiry.finish();
        onNavigated();
      }
      return thread;
    } catch (error) {
      if (!inquiry.current()) return null;
      if (isUnauthorizedApiError(error)) router.push(loginHref);
      else {
        failed.current = { account, attempt: inquiry.attempt, options: { key, request, loginHref, onOpened, onNavigated, draft, context } };
        inquiry.finish(conversationErrorMessage(error, "start"));
      }
      return null;
    } finally {
      inquiry.finish();
    }
  }, [account, enabled, inbox, isCurrent, owner, router, scope, session.isAuthenticated, session.role, identity]);

  const retryAttempt = snapshot.owner === owner ? snapshot.attempt : null;
  const retry = useCallback(() => {
    const attempt = failed.current;
    const current = readConversationInquiry();
    return attempt && retryAttempt === attempt.attempt && current.attempt === retryAttempt && current.error &&
      attempt.account === account && readAuthenticatedAccount() === account && isCurrent()
      ? run(attempt.options) : Promise.resolve(null);
  }, [account, isCurrent, retryAttempt, run]);
  const clearError = useCallback(() => clearConversationInquiryError(owner), [owner]);
  const owned = snapshot.owner === owner && isCurrent();
  return { run, retry, inquiryKey: owned ? snapshot.key : null, starting: owned && snapshot.pending, error: owned ? snapshot.error : null, clearError };
}
