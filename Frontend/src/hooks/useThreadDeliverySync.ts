"use client";

import { useEffect, useRef } from "react";
import { fetchConversationThread } from "@/services/conversations";
import type { ThreadMessage } from "@/types/messages";
import { useAuthenticatedRequestScope } from "@/hooks/useAuthenticatedRequestScope";

const PULL_MS = 12000;

/**
 * Picks up deferred booking-rejection messages that land on the next thread
 * fetch (backend delivers pending notifications on GET) without a socket event.
 */
export function useThreadDeliverySync(
  conversationId: string | null,
  ownerKey: string | null,
  enabled: boolean,
  onNewMessage: (message: ThreadMessage, conversationId: string) => void,
  /** When provided, skip the prime-only GET and treat these IDs as already seen. */
  seedMessageIds?: readonly string[] | null,
) {
  const { account, scope, isCurrent } = useAuthenticatedRequestScope(Boolean(ownerKey && conversationId), `${ownerKey ?? ""}:${conversationId ?? ""}`);
  const knownRef = useRef<Set<string>>(new Set());
  const primedRef = useRef(false);
  const handlerRef = useRef(onNewMessage);
  const seedRef = useRef(seedMessageIds);

  useEffect(() => {
    handlerRef.current = onNewMessage;
  }, [onNewMessage]);

  useEffect(() => {
    seedRef.current = seedMessageIds;
  }, [seedMessageIds]);

  useEffect(() => {
    const seed = seedRef.current;
    if (seed && seed.length > 0) {
      knownRef.current = new Set(seed);
      primedRef.current = true;
    } else {
      knownRef.current = new Set();
      primedRef.current = false;
    }
  }, [conversationId, ownerKey, account]);

  useEffect(() => {
    if (!conversationId || !ownerKey || !enabled || !isCurrent() ||
      (ownerKey !== account?.userId && ownerKey !== account?.token)) return;
    const captured = scope.capture();

    let cancelled = false;

    // Prefer thread IDs already loaded by the primary fetch so the first pull can deliver.
    if (!primedRef.current) {
      const seed = seedRef.current;
      if (seed && seed.length > 0) {
        knownRef.current = new Set(seed);
        primedRef.current = true;
      }
    }

    let pullController: AbortController | null = null;

    const pull = () => {
      if (cancelled || !captured() || !isCurrent()) return;
      pullController?.abort();
      const controller = new AbortController();
      pullController = controller;
      void fetchConversationThread(conversationId, controller.signal)
        .then((data) => {
          if (cancelled || controller.signal.aborted || !captured() || !isCurrent()) return;
          if (!primedRef.current) {
            knownRef.current = new Set(data.messages.map((item) => item.id));
            primedRef.current = true;
            return;
          }
          for (const message of data.messages) {
            if (knownRef.current.has(message.id)) continue;
            knownRef.current.add(message.id);
            handlerRef.current(message, conversationId);
          }
        })
        .catch(() => undefined);
    };

    pull();
    const first = window.setTimeout(pull, 2500);
    const timer = window.setInterval(pull, PULL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") pull();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", pull);

    return () => {
      cancelled = true;
      pullController?.abort();
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", pull);
    };
  }, [conversationId, enabled, ownerKey, account, scope, isCurrent]);
}
