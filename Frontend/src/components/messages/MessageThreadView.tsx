"use client";

import { useEffect, useState, type ReactNode } from "react";
import MabroukFigure from "@/components/brand/MabroukFigure";
import MessageComposer from "@/components/messages/MessageComposer";
import ThreadMessageItem from "@/components/messages/ThreadMessageItem";
import { useUiLang } from "@/components/layout/LanguageProvider";
import { useRejectionArrival } from "@/hooks/useRejectionArrival";
import { useRetryingMessages } from "@/hooks/useRetryingMessages";
import { useThreadScroll } from "@/hooks/useThreadScroll";
import { useConversationReadState } from "@/hooks/useConversationReadState";
import { useT } from "@/i18n";
import { isBookingRejectionContent } from "@/lib/booking-rejection-message";
import { conversationAvatarInitials, conversationHallLabel } from "@/lib/conversation-display";
import { isSameUserId } from "@/lib/current-user";
import type { MessageThread, ThreadMessage, ThreadStatus } from "@/types/messages";

const NO_MESSAGES: ThreadMessage[] = [];

type MessageThreadViewProps = {
  status: ThreadStatus;
  thread: MessageThread | null;
  error: string | null;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  /** Shown instead of the sender's own name on incoming messages (e.g. "Wesal admin"). */
  peerDisplayName?: string | null;
  currentUserId: string | null;
  onRetryLoad: () => void;
  onRetrySend: (messageId: string) => void;
  onSend: (text: string) => void;
  draft: string;
  onDraftChange: (value: string) => void;
  composerEnabled: boolean;
  onBack?: () => void;
  composerId?: string;
  conversationId?: string | null;
  variant?: "page" | "widget";
  appearance?: "default" | "owner";
  context?: ReactNode;
  notice?: ReactNode;
  attachmentPreviewUrl?: string | null;
  attachmentName?: string | null;
  attachmentBusy?: boolean;
  onPickAttachment?: (file: File) => void;
  onClearAttachment?: () => void;
  promptAttach?: boolean;
};

export default function MessageThreadView({
  status,
  thread,
  error,
  title,
  subtitle,
  badge,
  peerDisplayName,
  currentUserId,
  onRetryLoad,
  onRetrySend,
  onSend,
  draft,
  onDraftChange,
  composerEnabled,
  onBack,
  composerId,
  conversationId,
  variant = "page",
  appearance = "default",
  context,
  notice,
  attachmentPreviewUrl,
  attachmentName,
  attachmentBusy,
  onPickAttachment,
  onClearAttachment,
  promptAttach = false,
}: MessageThreadViewProps) {
  const t = useT();
  const lang = useUiLang();
  const localizedHallName = thread ? conversationHallLabel(thread, lang) : "";
  // Stable fallback: a fresh `[]` per render would defeat reference checks in child hooks.
  const messages = thread?.messages ?? NO_MESSAGES;
  const lastMessage = messages[messages.length - 1];
  const displayedConversationId = conversationId ?? thread?.conversationId ?? null;
  const viewRef = useConversationReadState(
    displayedConversationId,
    currentUserId,
    Boolean(thread && thread.conversationId === displayedConversationId && (status === "ready" || status === "empty")),
    `${messages.length}:${lastMessage?.id ?? ""}`,
    variant,
  );
  const { scrollerRef, unseenCount, unseenRejection, onScroll, scrollToLatest } = useThreadScroll(
    conversationId ?? thread?.conversationId ?? null,
    messages.length,
    Boolean(lastMessage && isBookingRejectionContent(lastMessage.content)),
  );
  const arrivingId = useRejectionArrival(conversationId ?? thread?.conversationId ?? null, messages);
  const { markRetrying, isRetrying } = useRetryingMessages(messages);
  const showEmpty = (status === "empty" || status === "ready") && messages.length === 0;
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const sync = () => setIsOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  const widget = variant === "widget";
  const owner = appearance === "owner";
  const inboxLabel = t("messages.title");
  const showEyebrow = !owner && title.trim() !== inboxLabel;

  return (
    <section
      className={`flex min-h-0 min-w-0 flex-1 flex-col ${
        owner ? "owner-chat-thread bg-white" : widget ? "bg-[var(--wesal-pink)]" : "bg-white"
      }`}
      data-testid="message-thread"
    >
      <header
        className={`flex shrink-0 items-center gap-2 px-3 py-2.5 sm:px-4 sm:py-3 ${
          owner
            ? "owner-chat-thread-head"
            : widget
              ? "border-b border-[var(--wesal-maroon)]/15"
              : "border-b border-[var(--wesal-border)]"
        }`}
      >
        {onBack ? (
          <button
            type="button"
            className={
              owner
                ? "owner-chat-back"
                : widget
                  ? "mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--wesal-maroon)]/45 bg-white text-[var(--wesal-maroon)] shadow-[0_4px_12px_rgba(193,123,127,0.16)] transition hover:border-[var(--wesal-maroon)] hover:bg-[var(--wesal-maroon)] hover:text-white"
                  : "mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--wesal-border)] text-[var(--wesal-maroon)]"
            }
            aria-label={t("messages.backToInbox")}
            onClick={onBack}
          >
            <BackIcon />
          </button>
        ) : null}
        {owner ? (
          <span className="owner-chat-avatar" aria-hidden="true">
            {conversationAvatarInitials(title)}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          {showEyebrow ? (
            <p className="text-[0.68rem] font-semibold text-[var(--wesal-gold)]">{inboxLabel}</p>
          ) : null}
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-bold text-[var(--wesal-text)]">{title}</h2>
            {badge ? (
              <span
                className={
                  owner
                    ? "owner-chat-role"
                    : "shrink-0 rounded-full border border-[var(--wesal-border)] px-2 py-0.5 text-[0.65rem] font-semibold text-[var(--wesal-muted)]"
                }
              >
                {badge}
              </span>
            ) : null}
          </div>
          {subtitle && !owner ? (
            <p className="truncate text-xs text-[var(--wesal-muted)]">{subtitle}</p>
          ) : null}
        </div>
      </header>

      {context ? <div className="shrink-0 px-3 pb-2 empty:hidden sm:px-4">{context}</div> : null}

      {notice ? <div className="shrink-0 px-3 pt-2 empty:hidden sm:px-4">{notice}</div> : null}

      <div ref={viewRef} className="relative min-h-0 flex-1">
        <div
          ref={scrollerRef}
          className={`absolute inset-0 space-y-3 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-3 sm:px-4 sm:py-4 ${
            owner ? "owner-chat-thread-body" : widget ? "bg-[var(--wesal-pink-soft)]" : "bg-[#fbf8f5]"
          }`}
          data-testid="message-thread-body"
          onScroll={onScroll}
        >
          {status === "idle" ? (
            <div
              className="flex flex-col items-center px-2 py-10 text-center"
              data-testid="thread-select-conversation"
            >
              <MabroukFigure
                pose="messageEmpty"
                size="md"
                rounded="2xl"
                className="mb-3 !h-32 !w-36 bg-transparent sm:!h-36 sm:!w-40"
              />
              <p className="text-sm leading-7 text-[var(--wesal-muted)]">
                {t("messages.selectConversation")}
              </p>
            </div>
          ) : null}

          {status === "loading" ? (
            <div aria-busy="true" data-testid="thread-loading">
              <span className="sr-only">{t("messages.threadLoading")}</span>
              <div className="space-y-3">
                <div className="h-12 w-2/3 animate-pulse rounded-2xl bg-white" />
                <div className="ms-auto h-12 w-1/2 animate-pulse rounded-2xl bg-white" />
                <div className="h-12 w-3/5 animate-pulse rounded-2xl bg-white" />
              </div>
            </div>
          ) : null}

          {isOffline ? (
            <div
              className="mb-3 flex items-center gap-3 rounded-2xl border border-[var(--wesal-border)] bg-white px-3 py-2.5"
              role="status"
              data-testid="thread-offline"
            >
              <MabroukFigure
                pose="offline"
                size="sm"
                rounded="2xl"
                className="!h-16 !w-[4.75rem] bg-transparent"
              />
              <p className="min-w-0 text-sm leading-6 text-[var(--wesal-muted)]">
                {t("messages.offline")}
              </p>
            </div>
          ) : null}

          {status === "error" ? (
            <div className="flex flex-col items-center px-2 py-10 text-center" data-testid="thread-error">
              <MabroukFigure
                pose="sendFail"
                size="md"
                rounded="2xl"
                className="mb-3 !h-32 !w-36 bg-transparent sm:!h-36 sm:!w-40"
              />
              <p className="text-sm leading-7 text-[var(--wesal-muted)]">{error ?? t("errors.thread.load")}</p>
              <button type="button" className="btn-outline mt-4 min-h-11" onClick={onRetryLoad}>
                {t("common.retry")}
              </button>
            </div>
          ) : null}

          {showEmpty ? (
            <div className="flex flex-col items-center px-2 py-10 text-center" data-testid="thread-empty">
              <MabroukFigure
                pose="messageEmpty"
                size="md"
                rounded="2xl"
                className="mb-3 !h-32 !w-36 bg-transparent sm:!h-36 sm:!w-40"
              />
              <p className="text-sm leading-7 text-[var(--wesal-muted)]">
                {t("messages.threadEmpty")}
              </p>
            </div>
          ) : null}

          {status !== "loading" && status !== "error" && status !== "idle"
            ? messages.filter((message) => message?.id).map((message, index, list) => {
                const previous = index > 0 ? list[index - 1] : null;
                const groupedWithPrevious = Boolean(
                  previous &&
                    isSameUserId(previous.senderUserId, message.senderUserId) &&
                    previous.delivery !== "failed" &&
                    message.delivery !== "failed",
                );
                return (
                <ThreadMessageItem
                  key={message.id}
                  message={
                    peerDisplayName && !isSameUserId(message.senderUserId, currentUserId)
                      ? { ...message, senderName: peerDisplayName }
                      : message
                  }
                  own={isSameUserId(message.senderUserId, currentUserId)}
                  tone={owner ? "owner" : "default"}
                  retrying={isRetrying(message)}
                  hallId={thread?.hallId}
                  hallName={localizedHallName}
                  conversationId={conversationId ?? thread?.conversationId}
                  arriving={arrivingId === message.id}
                  groupedWithPrevious={groupedWithPrevious}
                  onRetrySend={(id) => {
                    markRetrying(id);
                    onRetrySend(id);
                  }}
                />
                );
              })
            : null}
        </div>

        {unseenCount > 0 ? (
          <button
            type="button"
            className="absolute inset-x-0 bottom-3 z-10 mx-auto w-fit rounded-full border border-[var(--wesal-border)] bg-white px-3 py-1.5 text-[0.7rem] font-semibold text-[var(--wesal-maroon)] shadow-[0_8px_20px_rgba(90,55,45,0.12)]"
            data-testid="thread-jump-latest"
            onClick={() => scrollToLatest(true)}
          >
            {unseenRejection ? t("messages.rejection.arrived") : t("messages.newBelow", { count: unseenCount })}
          </button>
        ) : null}
      </div>

      <MessageComposer
        id={composerId}
        value={draft}
        disabled={!composerEnabled}
        onChange={onDraftChange}
        onSend={onSend}
        variant={variant}
        appearance={appearance}
        attachmentPreviewUrl={attachmentPreviewUrl}
        attachmentName={attachmentName}
        attachmentBusy={attachmentBusy}
        onPickAttachment={onPickAttachment}
        onClearAttachment={onClearAttachment}
        promptAttach={promptAttach}
      />
    </section>
  );
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-4 w-4 rtl:rotate-180">
      <path
        d="M15 6 9 12l6 6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
