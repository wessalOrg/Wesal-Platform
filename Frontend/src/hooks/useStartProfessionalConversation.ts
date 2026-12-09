"use client";

import { useCallback } from "react";
import { useConversationInquiry } from "@/hooks/useConversationInquiry";
import { buildProfessionalContactLoginRedirectPath } from "@/lib/auth-storage";
import { createProfessionalConversation } from "@/services/conversations";

/** Starts/reuses a professional conversation within its initiating session. */
export function useStartProfessionalConversation() {
  const { run, retry, inquiryKey, starting, error } = useConversationInquiry();
  const start = useCallback((providerUserId: string, options?: { onOpened?: () => void; loginHref?: string }) => {
    const id = providerUserId.trim();
    if (!id) return Promise.resolve(null);
    return run({ key: `profile:${id}`, loginHref: options?.loginHref ?? buildProfessionalContactLoginRedirectPath(id),
      onOpened: options?.onOpened, request: signal => createProfessionalConversation(id, signal) });
  }, [run]);
  return { start, retry, inquiryKey, starting, error };
}
