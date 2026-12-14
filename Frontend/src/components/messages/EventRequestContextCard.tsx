"use client";

import type { ReactNode } from "react";
import EventRequestServiceIcon from "@/components/home/event-request/EventRequestServiceIcon";
import { useUiLang } from "@/components/layout/LanguageProvider";
import { useT } from "@/i18n";
import { eventRequestContextServiceLabelKey } from "@/lib/event-request-conversation-context";
import { formatEventRequestDateOnly } from "@/lib/event-request-validation";
import type { EventRequestConversationContext } from "@/types/event-request-conversation";
import type { EventRequestServiceQuestionKey } from "@/types/event-request";
import "./event-request-context-card.css";

type EventRequestContextCardProps = {
  context: EventRequestConversationContext;
  className?: string;
};

const SERVICE_ICON_KEY: Record<
  EventRequestConversationContext["serviceType"],
  EventRequestServiceQuestionKey
> = {
  HALL: "hall",
  DECORATION_GIFTS: "decoration_gifts",
  PHOTOGRAPHY: "photography",
};

/** Compact pinned Event Request summary at the top of a customer conversation. */
export default function EventRequestContextCard({
  context,
  className = "",
}: EventRequestContextCardProps) {
  const t = useT();
  const lang = useUiLang();
  const dateLabel =
    formatEventRequestDateOnly(context.eventDate, lang === "en" ? "en" : "ar") ??
    context.eventDate;
  const serviceLabel = t(eventRequestContextServiceLabelKey(context.serviceType));
  const serviceIconKey = SERVICE_ICON_KEY[context.serviceType];

  return (
    <article
      className={`event-request-context-card ${className}`.trim()}
      data-testid="event-request-context-card"
      data-service={context.serviceType}
      data-event-request-id={context.eventRequestId ?? undefined}
      aria-labelledby="event-request-context-heading"
    >
      <header className="event-request-context-header">
        <span className="event-request-context-header-icon" aria-hidden="true">
          <ClipboardIcon />
        </span>
        <div className="event-request-context-header-text">
          <h3 id="event-request-context-heading" className="event-request-context-title">
            {t("messages.eventRequest.title")}
          </h3>
          <p className="event-request-context-subtitle">
            {t("messages.eventRequest.subtitle")}
          </p>
        </div>
      </header>

      <dl className="event-request-context-fields">
        <ContextField
          label={t("messages.eventRequest.fields.seekerName")}
          value={context.seekerName}
          icon={<PersonIcon />}
          testId="event-request-context-seeker"
        />
        <ContextField
          label={t("messages.eventRequest.fields.eventDate")}
          value={dateLabel}
          icon={<CalendarIcon />}
          testId="event-request-context-date"
        />
        <ContextField
          label={t("messages.eventRequest.fields.eventType")}
          value={context.eventTypeLabel}
          icon={<EventTypeIcon />}
          testId="event-request-context-type"
        />
        <ContextField
          label={t("messages.eventRequest.fields.requestedService")}
          value={serviceLabel}
          icon={
            <span className="event-request-context-service-glyph" aria-hidden="true">
              <EventRequestServiceIcon serviceKey={serviceIconKey} />
            </span>
          }
          testId="event-request-context-service"
        />
      </dl>
    </article>
  );
}

function ContextField({
  label,
  value,
  icon,
  testId,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  testId: string;
}) {
  return (
    <div className="event-request-context-field" data-testid={testId}>
      <span className="event-request-context-field-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="event-request-context-field-text">
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    </div>
  );
}

function ClipboardIcon() {
  return (
    <svg viewBox="0 0 24 24" className="event-request-context-svg" fill="none" aria-hidden="true">
      <path
        d="M9 4.5h6M8 7.5h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M10 11.5h4M10 15h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="event-request-context-svg" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M5.5 18.5c1.4-3 3.6-4.5 6.5-4.5s5.1 1.5 6.5 4.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="event-request-context-svg" fill="none" aria-hidden="true">
      <rect x="3.75" y="5" width="16.5" height="15" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M8 3.5v3M16 3.5v3M3.75 9.5h16.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EventTypeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="event-request-context-svg" fill="none" aria-hidden="true">
      <path
        d="M7 14.5 12 4l5 10.5M9.2 14.5h5.6M8 19h8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
