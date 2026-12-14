"use client";

import type { RefObject } from "react";
import EventRequestServiceIcon from "@/components/home/event-request/EventRequestServiceIcon";
import { useT } from "@/i18n";
import type {
  EventRequestServiceQuestionKey,
  EventRequestSubmitSnapshot,
} from "@/types/event-request";
import { selectedServiceGroupsFromAnswers } from "@/types/event-request";

type EventRequestSuccessProps = {
  snapshot: EventRequestSubmitSnapshot;
  notifiedGroups?: EventRequestServiceQuestionKey[];
  onNewRequest: () => void;
  newRequestRef?: RefObject<HTMLButtonElement | null>;
};

const GROUP_LABEL_KEY: Record<EventRequestServiceQuestionKey, string> = {
  hall: "home.eventRequest.success.groups.halls",
  decoration_gifts: "home.eventRequest.success.groups.coordinators",
  photography: "home.eventRequest.success.groups.photographers",
};

export default function EventRequestSuccess({
  snapshot,
  notifiedGroups,
  onNewRequest,
  newRequestRef,
}: EventRequestSuccessProps) {
  const t = useT();
  const groups =
    notifiedGroups && notifiedGroups.length > 0
      ? notifiedGroups
      : selectedServiceGroupsFromAnswers(snapshot.services);

  return (
    <div
      className="event-request-success"
      data-testid="event-request-success"
      role="status"
      aria-live="polite"
    >
      <span className="event-request-success-badge" aria-hidden="true">
        ✓
      </span>
      <h3 className="event-request-success-title" id="event-request-success-heading">
        {t("home.eventRequest.success.title")}
      </h3>
      <p className="event-request-success-body">
        {t("home.eventRequest.success.description")}
      </p>

      {groups.length > 0 ? (
        <ul
          className="event-request-success-groups"
          aria-label={t("home.eventRequest.success.groupsLabel")}
        >
          {groups.map((key) => (
            <li key={key} className="event-request-success-group">
              <span className="event-request-service-icon" aria-hidden="true">
                <EventRequestServiceIcon serviceKey={key} />
              </span>
              <span>{t(GROUP_LABEL_KEY[key])}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <button
        ref={newRequestRef}
        type="button"
        className="event-request-new-request"
        data-testid="event-request-new-request"
        onClick={onNewRequest}
      >
        {t("home.eventRequest.success.newRequest")}
      </button>
    </div>
  );
}
