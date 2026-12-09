"use client";

import { useState } from "react";
import MabroukFigure from "@/components/brand/MabroukFigure";
import BookingRejectionCard from "@/components/messages/BookingRejectionCard";
import ChatImageLightbox from "@/components/messages/ChatImageLightbox";
import SubscriptionExpiryWarningCard from "@/components/messages/SubscriptionExpiryWarningCard";
import { useBookingRejectionMessage } from "@/hooks/useBookingRejectionMessage";
import { useMessageAttachment } from "@/hooks/useMessageAttachment";
import { useChatAttachmentPreview } from "@/hooks/useChatAttachmentPreview";
import { useSubscriptionExpiryWarningMessage } from "@/hooks/useSubscriptionExpiryWarningMessage";
import { useT } from "@/i18n";
import ProductInquiryCard from "@/components/offers/ProductInquiryCard";
import { messageContextCard } from "@/lib/conversation-mapper";
import { isChatImageUrl, paymentReceiptNoticeCaption, safeMessageText } from "@/lib/chat-image-message";
import { formatRelativeTime } from "@/lib/relative-time";
import type { ThreadMessage } from "@/types/messages";

type ThreadMessageItemProps = {
  message: ThreadMessage;
  own: boolean;
  retrying: boolean;
  hallId?: string | null;
  hallName: string;
  conversationId?: string | null;
  arriving?: boolean;
  /** Hide repeated sender label when consecutive from the same peer. */
  groupedWithPrevious?: boolean;
  tone?: "default" | "owner";
  onRetrySend: (messageId: string) => void;
};

const attachmentErrorKeys = {
  "attachment-unavailable": "messages.attachmentRetryUnavailable",
  "attachment-unsupported": "messages.attachmentUnsupported",
  "attachment-rejected": "messages.attachmentRejected",
} as const;

export default function ThreadMessageItem({
  message,
  own,
  retrying,
  hallName,
  conversationId,
  arriving = false,
  groupedWithPrevious = false,
  tone = "default",
  onRetrySend,
}: ThreadMessageItemProps) {
  const classified = useBookingRejectionMessage(safeMessageText(message?.content), hallName ?? "");
  const expiryWarning = useSubscriptionExpiryWarningMessage(safeMessageText(message?.content), hallName ?? "");

  if (expiryWarning.kind === "subscription_expiry_warning") {
    return (
      <SubscriptionExpiryWarningCard
        details={expiryWarning.details}
        sentAt={message.sentAt}
        originalContent={message.content}
        arriving={arriving}
      />
    );
  }

  if (classified.kind === "booking_rejection") {
    return (
      <BookingRejectionCard
        details={classified.details}
        sentAt={message.sentAt}
        originalContent={message.content}
        arriving={arriving}
      />
    );
  }

  return (
    <ThreadBubble
      message={message}
      own={own}
      retrying={retrying}
      tone={tone}
      conversationId={conversationId}
      groupedWithPrevious={groupedWithPrevious}
      onRetrySend={onRetrySend}
    />
  );
}

function ThreadBubble({
  message,
  own,
  retrying,
  tone = "default",
  conversationId,
  groupedWithPrevious = false,
  onRetrySend,
}: {
  message: ThreadMessage;
  own: boolean;
  retrying: boolean;
  tone?: "default" | "owner";
  conversationId?: string | null;
  groupedWithPrevious?: boolean;
  onRetrySend: (messageId: string) => void;
}) {
  const t = useT();
  const pending = message.delivery === "pending";
  const failed = message.delivery === "failed";
  const historicalContext = messageContextCard(message);

  return (
    <article
      className={`flex min-w-0 ${own ? "justify-end" : "justify-start"} ${
        groupedWithPrevious ? "mt-1" : "mt-3"
      }`}
      data-testid="thread-message"
      data-own={own ? "true" : "false"}
      data-grouped={groupedWithPrevious ? "true" : "false"}
      data-delivery={retrying ? "retrying" : message.delivery}
    >
      <div className={`min-w-0 max-w-[85%] ${own ? "ms-8" : "me-6"}`}>
        {own || tone === "owner" || groupedWithPrevious ? null : (
          <p className="mb-1 truncate text-[0.68rem] text-[var(--wesal-muted)]">{message.senderName}</p>
        )}
        <div
          className={
            tone === "owner"
              ? own
                ? `owner-chat-bubble is-own ${pending ? "opacity-70" : ""}`
                : "owner-chat-bubble"
              : own
                ? `overflow-hidden rounded-2xl rounded-ee-md bg-[var(--wesal-maroon)] px-3.5 py-2.5 text-[0.82rem] leading-6 break-words whitespace-pre-wrap [overflow-wrap:anywhere] text-white shadow-[0_6px_16px_rgba(193,123,127,0.28)] ${pending ? "opacity-70" : ""}`
                : "overflow-hidden rounded-2xl rounded-es-md border border-[var(--wesal-border)] bg-white px-3.5 py-2.5 text-[0.82rem] leading-6 break-words whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--wesal-text)]"
          }
        >
          {historicalContext ? <ProductInquiryCard context={historicalContext} variant="compact" historical /> : null}
          <ThreadBubbleBody message={message} conversationId={conversationId} />
        </div>
        {pending ? (
          <p className={`mt-1 text-[0.65rem] text-[var(--wesal-muted)] ${own ? "text-end" : "text-start"}`}>
            {retrying ? t("messages.retrying") : t("messages.sending")}
          </p>
        ) : failed ? (
          <div
            className={`mt-1.5 flex items-center gap-2 ${own ? "justify-end" : "justify-start"}`}
            data-testid="thread-send-failed"
          >
            <MabroukFigure
              pose="sendFail"
              size="sm"
              rounded="2xl"
              className="!h-14 !w-16 bg-transparent"
            />
            <div className={`min-w-0 ${own ? "text-end" : "text-start"}`}>
              <p className="text-[0.65rem] text-[#a86267]" role={message.retryError ? "alert" : undefined}>
                {t(message.retryError ? attachmentErrorKeys[message.retryError] : "messages.sendFailed")}
              </p>
              <button
                type="button"
                className="mt-0.5 inline-flex min-h-11 items-center text-[0.65rem] font-semibold text-[var(--wesal-maroon)] underline"
                onClick={() => onRetrySend(message.clientRequestId || message.id)}
              >
                {t("messages.retrySend")}
              </button>
            </div>
          </div>
        ) : (
          <p className={`mt-1 text-[0.65rem] text-[var(--wesal-muted)] ${own ? "text-end" : "text-start"}`}>
            {tone === "owner" ? formatClock(message.sentAt) : formatRelativeTime(message.sentAt)}
          </p>
        )}
      </div>
    </article>
  );
}

function ThreadBubbleBody({
  message,
  conversationId,
}: {
  message: ThreadMessage;
  conversationId?: string | null;
}) {
  const text = safeMessageText(message?.content);
  const caption = message.hasAttachment
    ? text.trim()
    : paymentReceiptNoticeCaption(text) || text;

  if (message.hasAttachment || message.localPreviewUrl) {
    return (
      <ChatAttachmentBubble
        conversationId={conversationId ?? null}
        messageId={message.id}
        rawUrl={message.attachmentUrl}
        localPreviewUrl={message.localPreviewUrl}
        localPreviewFile={message.localPreviewFile}
        caption={caption}
      />
    );
  }

  if (isChatImageUrl(text)) {
    return <ChatImageBubble src={text.trim()} />;
  }

  return text;
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function ChatAttachmentBubble({
  conversationId,
  messageId,
  rawUrl,
  localPreviewUrl,
  localPreviewFile,
  caption,
}: {
  conversationId: string | null;
  messageId: string;
  rawUrl?: string | null;
  localPreviewUrl?: string | null;
  localPreviewFile?: File;
  caption: string;
}) {
  const t = useT();
  const remote = useMessageAttachment(
    conversationId,
    messageId.startsWith("local:") ? null : messageId,
    Boolean(conversationId) && !messageId.startsWith("local:"),
    rawUrl,
  );
  // Keep a failed/pending preview through retries, then hand over to the downloaded
  // attachment. The preview owner releases its URL only after that DOM commit.
  const preview = useChatAttachmentPreview(remote.url ? null : localPreviewFile);
  const src = localPreviewUrl || remote.url || preview;

  return (
    <div className="space-y-2">
      {src ? (
        <ChatImageBubble src={src} />
      ) : remote.status === "error" ? (
        <p>{t("messages.imagePreview")}</p>
      ) : (
        <p>{t("messages.imagePreview")}</p>
      )}
      {caption ? <p>{caption}</p> : null}
    </div>
  );
}

function ChatImageBubble({ src }: { src: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="-mx-1 -my-1 block overflow-hidden rounded-xl"
        onClick={() => setOpen(true)}
        data-testid="chat-image-thumb"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- remote / uploaded chat image */}
        <img src={src} alt={t("messages.imagePreview")} className="max-h-56 w-full object-cover" />
      </button>
      {open ? (
        <ChatImageLightbox src={src} alt={t("messages.imageLightbox")} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
