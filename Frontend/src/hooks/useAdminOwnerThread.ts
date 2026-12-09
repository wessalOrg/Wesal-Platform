"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConversationRealtime } from "@/hooks/useConversationRealtime";
import { useThreadDeliverySync } from "@/hooks/useThreadDeliverySync";
import { useAuthenticatedRequestScope } from "@/hooks/useAuthenticatedRequestScope";
import { toAdminOwnerMessageError } from "@/lib/admin-owner-message-errors";
import { localsStillOpen, mergeServerMessages, upsertThreadMessage } from "@/lib/thread-messages";
import { sendAdminHallMessage } from "@/services/admin-halls";
import {
  fetchConversationThread,
  fetchInboxConversations,
  sendConversationMessage,
} from "@/services/conversations";
import type { AdminOwnerMessageTarget } from "@/types/admin-halls";
import type { MessageThread, ThreadMessage, ThreadStatus } from "@/types/messages";

function newClientRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyThread(target: AdminOwnerMessageTarget, conversationId = ""): MessageThread {
  return {
    conversationId,
    hallId: target.hallId,
    hallName: target.hallName,
    messages: [],
  };
}

const THREAD_LOAD_ERRORS = {
  unauthorized: "errors.conversation.unauthorized",
  forbidden: "errors.conversation.accessDenied",
  not_found: "errors.conversation.missing",
  validation: "errors.thread.load",
  network: "errors.thread.load",
  generic: "errors.thread.load",
} as const;

export function useAdminOwnerThread(
  target: AdminOwnerMessageTarget | null,
  sessionKey: string | null,
) {
  const hallId = target?.hallId?.trim() || null;
  const focusConversationId = target?.conversationId?.trim() || null;
  const [retryTick, setRetryTick] = useState(0);
  const requestKey =
    sessionKey && (hallId || focusConversationId)
      ? `${sessionKey}:${hallId ?? ""}:${focusConversationId ?? ""}:${retryTick}`
      : null;
  const { account, scope, isCurrent } = useAuthenticatedRequestScope(Boolean(requestKey), requestKey ?? "");
  const currentSession = useCallback(() => isCurrent() && (sessionKey === account?.userId || sessionKey === account?.token), [isCurrent, sessionKey, account]);
  const [seenScope, setSeenScope] = useState(scope);
  const [seenKey, setSeenKey] = useState<string | null>(null);
  const [status, setStatus] = useState<ThreadStatus>("idle");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [thread, setThread] = useState<MessageThread | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [deliveryPending, setDeliveryPending] = useState(false);
  const [sending, setSending] = useState(false);
  const localsRef = useRef<Record<string, ThreadMessage[]>>({});
  const sendingRef = useRef<Set<string>>(new Set());
  const controllersRef = useRef<Set<AbortController>>(new Set());

  if (requestKey !== seenKey || seenScope !== scope) {
    setSeenScope(scope);
    setSeenKey(requestKey);
    setStatus(requestKey ? "loading" : "idle");
    setConversationId(focusConversationId);
    setThread(null);
    setErrorKey(null);
    setDeliveryPending(false);
    setSending(false);
  }

  useEffect(() => {
    localsRef.current = {};
    sendingRef.current = new Set();
    const controllers = new Set<AbortController>();
    controllersRef.current = controllers;
    return () => controllers.forEach(controller => controller.abort());
  }, [scope]);

  useEffect(() => {
    if (!sessionKey || !target || requestKey === null || !currentSession()) return;
    const scoped = target;
    const captured = scope.capture();

    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        if (focusConversationId && !hallId) {
          setConversationId(focusConversationId);
          const data = await fetchConversationThread(
            focusConversationId,
            controller.signal,
          );
          if (cancelled || !captured() || !currentSession()) return;
          const merged = mergeServerMessages(
            data.messages,
            localsRef.current[hallId || focusConversationId] ?? [],
          );
          localsRef.current[hallId || focusConversationId] = localsStillOpen(merged);
          setThread({
            ...data,
            hallId: data.hallId || scoped.hallId,
            hallName: data.hallName || scoped.hallName || scoped.ownerName || "",
            messages: merged,
          });
          setStatus(merged.length === 0 ? "empty" : "ready");
          return;
        }

        if (!hallId) {
          setConversationId(null);
          setThread(emptyThread(scoped));
          setStatus("empty");
          return;
        }

        const inbox = await fetchInboxConversations(controller.signal);
        if (cancelled || !captured() || !currentSession()) return;
        const match =
          inbox.find((item) => item.hallId.toLowerCase() === hallId.toLowerCase()) ?? null;
        if (!match) {
          setConversationId(null);
          setThread(emptyThread(scoped));
          setStatus("empty");
          return;
        }

        setConversationId(match.conversationId);
        const data = await fetchConversationThread(
          match.conversationId,
          controller.signal,
        );
        if (cancelled || !captured() || !currentSession()) return;
        const merged = mergeServerMessages(
          data.messages,
          localsRef.current[hallId || match.conversationId] ?? [],
        );
        localsRef.current[hallId || match.conversationId] = localsStillOpen(merged);
        setThread({
          ...data,
          hallId: data.hallId || scoped.hallId,
          hallName: data.hallName || scoped.hallName,
          messages: merged,
        });
        setStatus(merged.length === 0 ? "empty" : "ready");
      } catch (error) {
        if (cancelled || controller.signal.aborted || !captured() || !currentSession()) return;
        setConversationId(focusConversationId);
        if (focusConversationId) {
          setThread(null);
          setErrorKey(THREAD_LOAD_ERRORS[toAdminOwnerMessageError(error).kind]);
          setStatus("error");
        } else {
          // A hall without an established conversation retains its create-thread flow.
          setThread(emptyThread(scoped));
          setStatus("empty");
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [focusConversationId, hallId, requestKey, sessionKey, target, scope, currentSession]);

  // Scope identity includes the continuous login and this thread's lifetime.
  // Reopening A after A -> B starts a fresh instance and reloads authoritative data.
  const captureContext = useCallback(() => {
    const captured = scope.capture();
    return () => captured() && currentSession();
  }, [scope, currentSession]);

  const applyIncoming = useCallback((incoming: ThreadMessage, forConversationId: string) => {
    if (!currentSession() || !forConversationId ||
      (conversationId && conversationId !== forConversationId)) return;
    const valid = captureContext();
    const message = { ...incoming, delivery: incoming.delivery ?? "sent" as const };
    const localKey = hallId || forConversationId;
    localsRef.current[localKey] = upsertThreadMessage(localsRef.current[localKey] ?? [], message);
    setThread(current => {
      if (!valid() || !current || (current.conversationId && current.conversationId !== forConversationId)) return current;
      return { ...current, conversationId: current.conversationId || forConversationId,
        messages: upsertThreadMessage(current.messages, message) };
    });
    setConversationId(current => valid() ? current || forConversationId : current);
    setStatus(current => valid() && current !== "error" && current !== "idle" ? "ready" : current);
  }, [currentSession, conversationId, captureContext, hallId]);

  useConversationRealtime(conversationId, sessionKey, payload => {
    applyIncoming(payload.message, payload.conversationId);
  });
  const deliverySeedIds = useMemo(
    () => thread?.messages.map((message) => message.id) ?? null,
    [thread],
  );
  useThreadDeliverySync(
    conversationId,
    sessionKey,
    status === "ready" || status === "empty",
    applyIncoming,
    deliverySeedIds,
  );

  // Each attempt owns its client request ID; finally/error callbacks may only
  // update the same still-active thread instance. No automatic resending.
  const submit = useCallback(async (pending: ThreadMessage) => {
    const valid = captureContext();
    const requestId = pending.clientRequestId;
    if (!valid() || !target || !requestId || (!hallId && !conversationId) || sendingRef.current.has(requestId)) return false;
    const localKey = hallId || conversationId!;
    // The generic conversation service supports cancellation; the hall send
    // service does not. Both still require the scope guard after every await.
    const controller = hallId ? null : new AbortController();
    const controllers = controllersRef.current;
    if (controller) controllers.add(controller);
    sendingRef.current.add(requestId);
    localsRef.current[localKey] = upsertThreadMessage(localsRef.current[localKey] ?? [], pending);
    setThread(current => !valid() ? current : {
      ...(current ?? emptyThread(target, conversationId ?? "")),
      messages: upsertThreadMessage(current?.messages ?? [], pending),
    });
    setSending(true);
    setStatus("ready");
    setErrorKey(null);
    try {
      if (hallId) {
        const saved = await sendAdminHallMessage(hallId, pending.content);
        if (!valid()) return false;
        // An established conversation can never be replaced by a write response.
        if (conversationId && saved.conversationId !== conversationId) throw new Error("Unexpected conversation");
        if (saved.deliveryPending || saved.ownerBlocked) setDeliveryPending(true);
        applyIncoming({ ...pending, id: saved.messageId, content: saved.content,
          sentAt: saved.sentAt, delivery: "sent" }, saved.conversationId);
      } else {
        const saved = await sendConversationMessage(conversationId!, pending.content, requestId, controller?.signal);
        if (!valid()) return false;
        applyIncoming({ ...saved, clientRequestId: requestId,
          senderUserId: saved.senderUserId || pending.senderUserId,
          senderName: saved.senderName || pending.senderName, delivery: "sent" }, conversationId!);
      }
      return true;
    } catch (error) {
      if (!valid()) return false;
      // A realtime echo can confirm delivery despite an HTTP timeout/failure.
      if (localsRef.current[localKey]?.some(item => item.clientRequestId === requestId && item.delivery === "sent")) return true;
      const failed: ThreadMessage = { ...pending, delivery: "failed" };
      localsRef.current[localKey] = upsertThreadMessage(localsRef.current[localKey] ?? [], failed);
      setErrorKey(toAdminOwnerMessageError(error).message);
      setThread(current => !valid() || !current ? current : {
        ...current, messages: upsertThreadMessage(current.messages, failed),
      });
      return false;
    } finally {
      if (controller) controllers.delete(controller);
      if (valid()) {
        sendingRef.current.delete(requestId);
        setSending(sendingRef.current.size > 0);
      }
    }
  }, [captureContext, target, hallId, conversationId, applyIncoming]);

  const send = useCallback((raw: string, currentUserId: string | null, senderName: string) => {
    const content = raw.trim();
    if (!content || !sessionKey) return Promise.resolve(false);
    const clientRequestId = newClientRequestId();
    return submit({ id: 'local:' + clientRequestId, clientRequestId,
      senderUserId: currentUserId ?? "", senderName, content,
      sentAt: new Date().toISOString(), delivery: "pending" });
  }, [sessionKey, submit]);

  const retrySend = useCallback((messageId: string, currentUserId: string | null, senderName: string) => {
    if (!currentSession()) return Promise.resolve(false);
    const message = thread?.messages.find(item => item.id === messageId || item.clientRequestId === messageId);
    if (!message?.clientRequestId || message.delivery !== "failed") return Promise.resolve(false);
    // A queued click may still hold the callback from a failed render after
    // another attempt has already succeeded. Consult the live operation state.
    const live = localsRef.current[hallId || conversationId || ""]?.find(
      item => item.clientRequestId === message.clientRequestId,
    );
    if (live?.delivery !== "failed") return Promise.resolve(false);
    return submit({ ...message, senderUserId: currentUserId ?? message.senderUserId,
      senderName: senderName || message.senderName, delivery: "pending" });
  }, [currentSession, thread, submit, hallId, conversationId]);

  return {
    status,
    thread,
    conversationId,
    errorKey,
    deliveryPending,
    sending,
    retry: () => setRetryTick((n) => n + 1),
    send,
    retrySend,
    captureContext,
  };
}
