"use client";

import { useUiLang } from "@/components/layout/LanguageProvider";
import { useT } from "@/i18n";
import { conversationAvatarInitials } from "@/lib/conversation-display";
import {
  formatEventRequestNotificationDate,
  isEventRequestNotification,
} from "@/lib/event-request-notification";
import { formatNotificationTime } from "@/lib/platform-notification-routes";
import type { PlatformNotification, PlatformNotificationTone } from "@/types/platform-notification";

type NotificationItemProps = {
  item: PlatformNotification;
  variant?: "panel" | "feed";
  onOpen: (item: PlatformNotification) => void;
};

export default function NotificationItem({
  item,
  variant = "panel",
  onOpen,
}: NotificationItemProps) {
  const t = useT();
  const lang = useUiLang();
  const isMessage = item.type === "new_message";
  const avatarUrl = item.metadata.sender_avatar_url?.trim() || null;
  const senderName = item.metadata.sender_name?.trim() || item.title;
  const count = Number(item.metadata.message_count || 0);
  const unread = !item.is_read;
  const feed = variant === "feed";
  const { title, body } = resolveNotificationCopy(item, t, lang === "en" ? "en" : "ar");

  return (
    <button
      type="button"
      className={`wesal-notify-item group relative grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 rounded-2xl border text-start transition ${
        feed
          ? "border-[var(--wesal-border)] bg-white px-4 py-3.5 shadow-[0_6px_18px_rgba(90,55,45,0.05)] hover:border-[var(--wesal-maroon)]/30"
          : "seeker-notify-item border-transparent bg-white px-3 py-2.5 hover:bg-[var(--wesal-pink-soft)]"
      } ${unread ? "wesal-notify-item--unread bg-[var(--wesal-pink-soft)]" : ""}`}
      data-testid={`platform-notification-${item.id}`}
      data-type={item.type}
      data-read={unread ? "false" : "true"}
      onClick={() => onOpen(item)}
    >
      {isMessage ? (
        <span
          className="col-start-1 row-span-2 mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--wesal-maroon)] text-xs font-bold text-white"
          aria-hidden="true"
        >
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            conversationAvatarInitials(senderName)
          )}
        </span>
      ) : (
        <span
          className={`col-start-1 row-span-2 mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${toneSurface(item.tone)}`}
          aria-hidden="true"
        >
          <NotificationTypeIcon type={item.type} tone={item.tone} />
        </span>
      )}

      <span className="col-start-2 row-start-1 min-w-0">
        <span className="block break-words text-sm font-bold leading-5 text-[var(--wesal-maroon-dark)] [overflow-wrap:anywhere]">
          {isMessage ? senderName : title}
          {isMessage && count > 1 ? ` · ${count}` : ""}
        </span>
      </span>

      <span className="col-start-3 row-start-1 flex shrink-0 items-center gap-1.5 self-start pt-0.5">
        <span className="whitespace-nowrap text-[0.65rem] leading-none text-[var(--wesal-muted)]">
          {formatNotificationTime(item.created_at)}
        </span>
        {unread ? (
          <span
            className="h-2 w-2 shrink-0 rounded-full bg-[#c62828]"
            aria-hidden="true"
            data-testid="notification-unread-dot"
          />
        ) : feed ? (
          <ChevronIcon />
        ) : null}
      </span>

      <span className="col-start-2 col-end-4 row-start-2 min-w-0">
        <span className="line-clamp-3 block break-words text-xs leading-5 text-[var(--wesal-muted)] [overflow-wrap:anywhere]">
          {body}
        </span>
        {item.action_label ? (
          <span className="wesal-notify-item-action mt-1 inline-block text-[0.7rem] font-bold text-[var(--wesal-maroon)]">
            {item.action_label}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function resolveNotificationCopy(
  item: PlatformNotification,
  t: (key: string, params?: Record<string, string | number>) => string,
  lang: "ar" | "en",
): { title: string; body: string } {
  const serverTitle = item.title?.trim() ?? "";
  const serverBody = item.body?.trim() ?? "";
  if (serverTitle || serverBody) {
    return { title: serverTitle || serverBody, body: serverBody };
  }

  if (!isEventRequestNotification(item.type) || !item.titleKey || !item.bodyKey) {
    return { title: serverTitle, body: serverBody };
  }

  const name = item.params.name?.trim() || item.metadata.user_name?.trim() || "";
  const date =
    formatEventRequestNotificationDate(item.params.date || item.metadata.date, lang) || "";
  const eventType = item.params.eventType?.trim() || "";
  if (!name || !date || !eventType) {
    return { title: serverTitle, body: serverBody };
  }

  const params = { name, date, eventType };
  return {
    title: t(item.titleKey, params),
    body: t(item.bodyKey, params),
  };
}

function toneSurface(tone: PlatformNotificationTone): string {
  if (tone === "success") return "bg-[#e8f6ee] text-[#1f7a45]";
  if (tone === "danger") return "bg-[#fdecee] text-[#b42318]";
  if (tone === "warning") return "bg-[#fff4df] text-[#b47912]";
  return "bg-[var(--wesal-pink-soft)] text-[var(--wesal-maroon)]";
}

function NotificationTypeIcon({
  type,
  tone,
}: {
  type: PlatformNotification["type"];
  tone: PlatformNotificationTone;
}) {
  switch (type) {
    case "event_request_hall":
      return <svg data-testid="event-request-hall-icon" viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true"><path d="M4 20V9l8-5 8 5v11H4Zm5 0v-7h6v7M2 9l10-7 10 7" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>;
    case "event_request_decoration_gifts":
      return <svg data-testid="event-request-gifts-icon" viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true"><path d="M4 11h16v9H4v-9Zm-1-4h18v4H3V7Zm9 0v13M12 7C3 8 5 0 9 4l3 3Zm0 0c9 1 7-7 3-3l-3 3Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>;
    case "event_request_photography":
      return <svg data-testid="event-request-photography-icon" viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true"><path d="M4 7h4l2-3h4l2 3h4v13H4V7Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><circle cx="12" cy="13" r="4" stroke="currentColor" strokeWidth="1.7" /></svg>;
    case "account_needs_edit":
    case "offer_edits_saved":
    case "post_edits_saved":
      return <PencilIcon />;
    case "account_rejected":
      return <CloseIcon />;
    case "post_deleted":
    case "offer_deleted":
      return <TrashIcon />;
    case "offer_published":
      return <MegaphoneIcon />;
    case "account_approved":
    case "account_unlocked":
      return <CheckIcon />;
    case "offer_ending_soon":
      return <ClockIcon />;
    case "offer_stopped":
      return <PauseIcon />;
    case "publishing_restricted":
    case "account_locked":
      return <LockIcon />;
    case "new_message":
      return <MailIcon />;
    case "post_comment":
    case "post_comment_reply":
      return <ChatIcon />;
    default:
      return tone === "success" ? <CheckIcon /> : <BellIcon />;
  }
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[var(--wesal-muted)] rtl:rotate-180" fill="none" aria-hidden="true">
      <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="M7 10a5 5 0 0 1 10 0v2.6l1.1 1.9H5.9L7 12.6V10Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M10.2 17.5a1.8 1.8 0 0 0 3.6 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path d="m6.5 12.5 3.2 3.2 7.8-7.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path d="m7 7 10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path d="m4.5 15.5 9.7-9.7a2 2 0 0 1 2.8 2.8L7.3 18.3 4 19.2l.5-3.7Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

function MegaphoneIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path d="M4 10v4h2l8 4V6L6 10H4Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M18 9.5a3.5 3.5 0 0 1 0 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 8.5V12l2.5 1.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path d="M9 7.5v9M15 7.5v9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path d="M5 7h14M9 7V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8V7m-7.5 0 .7 11.2A1.8 1.8 0 0 0 10 20h4a1.8 1.8 0 0 0 1.8-1.8L16.5 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <rect x="5.5" y="10" width="13" height="9" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.5 10V8a3.5 3.5 0 0 1 7 0v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <rect x="3.5" y="6" width="17" height="12" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="m5 8 7 5 7-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path d="M3 7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8l-5 3V7Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}
