"use client";

import { useCallback } from "react";
import { useConversationInquiry } from "@/hooks/useConversationInquiry";
import { startConversationFromOffer, startConversationFromPost } from "@/services/conversations";

type ContentKind = "post" | "offer";

/** Starts a post/offer inquiry without changing existing context or API semantics. */
export function useStartContentConversation() {
  const { run, retry, inquiryKey, starting, error, clearError } = useConversationInquiry();
  const start = useCallback((kind: ContentKind, contentId: string,
    options?: { onOpened?: () => void; onNavigated?: () => void; loginHref?: string; draft?: string; providerUserId?: string | null }) => {
    if (!contentId) return Promise.resolve(null);
    const provider = options?.providerUserId?.trim();
    const loginHref = options?.loginHref ?? `/login?redirect=${encodeURIComponent(provider
      ? `/professionals/${encodeURIComponent(provider)}` : kind === "post"
      ? `/posts/${encodeURIComponent(contentId)}` : `/discover?filter=Offers&offer=${encodeURIComponent(contentId)}`)}`;
    return run({ key: `${kind}:${contentId}`, context: { kind, id: contentId }, loginHref, onOpened: options?.onOpened, onNavigated: options?.onNavigated, draft: options?.draft,
      request: (signal, trackLink) => kind === "post" ? startConversationFromPost(contentId, signal, { providerUserId: options?.providerUserId, trackLink }) : startConversationFromOffer(contentId, signal, { providerUserId: options?.providerUserId, trackLink }) });
  }, [run]);
  return { start, retry, inquiryKey, starting, error, clearError };
}
