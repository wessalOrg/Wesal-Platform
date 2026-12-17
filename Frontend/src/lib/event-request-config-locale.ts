import { translate } from "@/i18n/translate";
import type { UiLang } from "@/i18n/types";
import {
  isEventRequestBackendEventType,
  type EventRequestBackendEventType,
} from "@/lib/event-request-config-map";
import type {
  EventRequestConfig,
  EventRequestServiceQuestionKey,
} from "@/types/event-request";

/**
 * Live GET /event-requests/configuration currently returns Arabic wording only.
 * English UI copy is applied on the frontend from the stable event-type ids.
 */
const TYPE_LABEL_KEYS = {
  GRADUATION: "home.eventRequest.types.graduation",
  WEDDING: "home.eventRequest.types.wedding",
  NEWBORN: "home.eventRequest.types.newborn",
  WORKSHOP: "home.eventRequest.types.workshop",
  IMPORTANT_EVENT: "home.eventRequest.types.importantEvent",
  YOUTH_PARTY: "home.eventRequest.types.youthParty",
} as const satisfies Record<EventRequestBackendEventType, string>;

const HALL_QUESTION_KEYS = {
  GRADUATION: "home.eventRequest.questions.hall.graduation",
  WEDDING: "home.eventRequest.questions.hall.wedding",
  NEWBORN: "home.eventRequest.questions.hall.newborn",
  WORKSHOP: "home.eventRequest.questions.hall.workshop",
  IMPORTANT_EVENT: "home.eventRequest.questions.hall.importantEvent",
  YOUTH_PARTY: "home.eventRequest.questions.hall.youthParty",
} as const satisfies Record<EventRequestBackendEventType, string>;

function englishQuestionLabel(
  eventType: EventRequestBackendEventType,
  key: EventRequestServiceQuestionKey,
): string {
  if (key === "hall") return translate(HALL_QUESTION_KEYS[eventType], "en");
  if (key === "decoration_gifts") {
    return translate("home.eventRequest.questions.decorationGifts", "en");
  }
  return translate("home.eventRequest.questions.photography", "en");
}

export function localizeEventRequestConfig(
  config: EventRequestConfig,
  lang: UiLang,
): EventRequestConfig {
  if (lang !== "en") return config;

  return {
    eventTypes: config.eventTypes.map((type) => {
      const eventTypeId = type.id;
      if (!isEventRequestBackendEventType(eventTypeId)) return type;

      return {
        ...type,
        label: translate(TYPE_LABEL_KEYS[eventTypeId], "en"),
        questions: type.questions.map((question) => ({
          ...question,
          label: englishQuestionLabel(eventTypeId, question.key),
        })),
      };
    }),
  };
}
