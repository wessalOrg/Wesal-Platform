"use client";

import { useEffect, useState } from "react";
import api from "@/lib/api";

function attachmentRequestPath(
  conversationId: string,
  messageId: string,
  rawUrl?: string | null,
): string {
  const raw = (rawUrl ?? "").trim();
  const match = raw.match(/\/conversations\/[^/]+\/messages\/[^/]+\/attachment/i);
  if (match) return match[0];
  return `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/attachment`;
}

export function useMessageAttachment(
  conversationId: string | null,
  messageId: string | null,
  enabled: boolean,
  rawUrl?: string | null,
) {
  const scopedConversation = conversationId?.trim() || null;
  const scopedMessage = messageId?.trim() || null;
  const active = enabled && scopedConversation !== null && scopedMessage !== null;
  // One key per request so a stale result can never be shown for a newer message.
  const requestKey = active ? `${scopedConversation}|${scopedMessage}|${rawUrl ?? ""}` : null;
  const [result, setResult] = useState<AttachmentResult | null>(null);

  useEffect(() => {
    if (!requestKey || !scopedConversation || !scopedMessage) return;

    const controller = new AbortController();
    let cancelled = false;
    let objectUrl: string | null = null;

    const inactive = () => cancelled || controller.signal.aborted;

    void api
      .get<Blob>(attachmentRequestPath(scopedConversation, scopedMessage, rawUrl), {
        responseType: "blob",
        timeout: 15000,
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (inactive()) return;
        if (!data || (typeof Blob !== "undefined" && data.size === 0)) {
          if (!inactive()) setResult({ key: requestKey, url: null, status: "error" });
          return;
        }
        if (inactive()) return;
        const nextUrl = URL.createObjectURL(data);
        if (inactive()) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        objectUrl = nextUrl;
        setResult({ key: requestKey, url: objectUrl, status: "ready" });
      })
      .catch((error: unknown) => {
        if (inactive()) return;
        if (typeof error === "object" && error !== null && "code" in error && error.code === "ERR_CANCELED") {
          return;
        }
        setResult({ key: requestKey, url: null, status: "error" });
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [rawUrl, requestKey, scopedConversation, scopedMessage]);

  // Derive from the current key: results for a previous request are ignored.
  if (!requestKey) return { url: null, status: "idle" as const };
  if (result?.key === requestKey) return { url: result.url, status: result.status };
  return { url: null, status: "loading" as const };
}

type AttachmentResult = {
  key: string;
  url: string | null;
  status: "ready" | "error";
};
