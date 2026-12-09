"use client";

import ConversationInquiryFeedback from "@/components/messages/ConversationInquiryFeedback";
import { useStartContentConversation } from "@/hooks/useStartContentConversation";
import { useT } from "@/i18n";

type PostInquiryButtonProps = {
  kind: "post" | "offer";
  contentId: string;
  /** Professional owner id — used as fallback when offer conversation start fails. */
  providerUserId?: string | null;
  className?: string;
  variant?: "primary" | "outline";
  label?: string;
  onNavigated?: () => void;
};

export default function PostInquiryButton({
  kind,
  contentId,
  providerUserId,
  className = "",
  variant = "primary",
  label,
  onNavigated,
}: PostInquiryButtonProps) {
  const t = useT();
  const { start, starting: busy, error: failure, retry, inquiryKey } = useStartContentConversation();
  const starting = busy && inquiryKey === `${kind}:${contentId}`;
  const error = inquiryKey === `${kind}:${contentId}` ? failure : null;

  return (
    <div className={className}>
      <button
        type="button"
        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 px-4 text-sm font-bold ${
          variant === "primary" ? "btn-primary" : "btn-outline"
        }`}
        aria-busy={starting}
        disabled={starting || !contentId}
        onClick={() => {
          void start(kind, contentId, { providerUserId, onNavigated });
        }}
        data-testid={`${kind}-inquiry-button`}
      >
        <ChatIcon />
        {starting
          ? t("posts.inquiry.starting")
          : label ?? (kind === "offer"
            ? t("posts.inquiry.offer")
            : t("posts.inquiry.post"))}
      </button>
      <ConversationInquiryFeedback error={error} onRetry={() => { void retry(); }} />
    </div>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path
        d="M3 7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8l-5 3V7Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
