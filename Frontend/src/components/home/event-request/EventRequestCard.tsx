"use client";

import Image from "next/image";
import EventRequestForm from "@/components/home/event-request/EventRequestForm";
import { useT } from "@/i18n";

/**
 * Landing Event Request card (Tasks 1–4).
 * Live submit API remains blocked until a confirmed backend contract exists.
 */
export default function EventRequestCard() {
  const t = useT();

  return (
    <article
      className="event-request-card"
      data-testid="event-request-card"
      aria-labelledby="event-request-heading"
    >
      <div className="event-request-body">
        <header className="event-request-header">
          <div className="event-request-heading-row">
            <span className="event-request-icon" aria-hidden="true">
              <EventRequestCalendarIcon />
            </span>
            <div className="event-request-heading-copy">
              <h2 id="event-request-heading" className="event-request-title">
                {t("home.eventRequest.title")}
              </h2>
              <p className="event-request-description">
                {t("home.eventRequest.description")}
              </p>
            </div>
          </div>
        </header>

        <EventRequestForm />
      </div>

      <aside className="event-request-media" aria-hidden="true">
        <div className="event-request-media-frame">
          <Image
            src="/home/event-request-media.jpg"
            alt=""
            fill
            sizes="(min-width: 1024px) 24rem, 0px"
            className="event-request-media-img object-cover"
            priority={false}
          />
        </div>
      </aside>
    </article>
  );
}

function EventRequestCalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
      <rect
        x="3.75"
        y="5"
        width="16.5"
        height="15"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M8 3.5v3.2M16 3.5v3.2M3.75 9.5h16.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M12 12.2c-.9-.85-2.35-.55-2.7.55-.3.95.35 1.95 2.7 3.55 2.35-1.6 3-2.6 2.7-3.55-.35-1.1-1.8-1.4-2.7-.55Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
