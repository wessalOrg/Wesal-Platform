import type { EventRequestConfig, EventRequestIconKey } from "@/types/event-request";
import type { UiLang } from "@/i18n/types";
import {
  EVENT_REQUEST_BACKEND_EVENT_TYPES,
  type EventRequestBackendEventType,
  type EventRequestBackendTypeConfigurationDto,
} from "@/lib/event-request-config-map";

/**
 * Development / isolated-test fixture only.
 * Never used as a silent production fallback.
 * Enable with NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE=1 outside production.
 *
 * Identifiers match the confirmed backend EventType enum so fixture-driven
 * tests stay aligned with INT-01 / INT-02 contracts. English labels here are
 * test-only bilingual content — not a confirmed backend localization contract.
 */

type FixtureEvent = {
  id: EventRequestBackendEventType;
  iconKey: EventRequestIconKey;
  label: { ar: string; en: string };
  hall: { ar: string; en: string };
};

const SHARED_DECORATION = {
  ar: "هل تحتاج لمحلات تزيين وهدايا؟",
  en: "Do you need decoration and gift shops?",
} as const;

const SHARED_PHOTOGRAPHY = {
  ar: "هل تحتاج لمصورين؟",
  en: "Do you need photographers?",
} as const;

const FIXTURE_EVENTS: FixtureEvent[] = [
  {
    id: "GRADUATION",
    iconKey: "graduation",
    label: { ar: "حفل تخرج", en: "Graduation party" },
    hall: {
      ar: "هل تحتاج لقاعة أو مكان تعمل فيه حفل تخرجك؟",
      en: "Do you need a hall or venue for your graduation party?",
    },
  },
  {
    id: "WEDDING",
    iconKey: "wedding",
    label: { ar: "زفاف", en: "Wedding" },
    hall: {
      ar: "هل تحتاج لقاعة أو مكان تعمل فيه حفل زفافك؟",
      en: "Do you need a hall or venue for your wedding?",
    },
  },
  {
    id: "NEWBORN",
    iconKey: "newborn",
    label: { ar: "حفل مولود", en: "Newborn party" },
    hall: {
      ar: "هل تحتاج لقاعة أو مكان تعمل فيه حفل استقبال المولود؟",
      en: "Do you need a hall or venue for the newborn reception?",
    },
  },
  {
    id: "WORKSHOP",
    iconKey: "workshop",
    label: { ar: "ورشة عمل", en: "Workshop" },
    hall: {
      ar: "هل تحتاج لقاعة أو مكان تعمل فيه ورشة العمل؟",
      en: "Do you need a hall or venue for the workshop?",
    },
  },
  {
    id: "IMPORTANT_EVENT",
    iconKey: "important",
    label: { ar: "حدث مهم", en: "Important event" },
    hall: {
      ar: "هل تحتاج لقاعة أو مكان تعمل فيه الحدث؟",
      en: "Do you need a hall or venue for the event?",
    },
  },
  {
    id: "YOUTH_PARTY",
    iconKey: "youth",
    label: { ar: "حفلة شباب", en: "Youth party" },
    hall: {
      ar: "هل تحتاج لقاعة أو مكان تعمل فيه الحفلة؟",
      en: "Do you need a hall or venue for the party?",
    },
  },
];

export function getEventRequestConfigDevFixture(
  lang: UiLang = "ar",
): EventRequestConfig {
  const locale = lang === "en" ? "en" : "ar";
  return {
    eventTypes: FIXTURE_EVENTS.map((event) => ({
      id: event.id,
      iconKey: event.iconKey,
      label: event.label[locale],
      questions: [
        { key: "hall", label: event.hall[locale] },
        { key: "decoration_gifts", label: SHARED_DECORATION[locale] },
        { key: "photography", label: SHARED_PHOTOGRAPHY[locale] },
      ],
    })),
  };
}

/**
 * Source-derived Arabic API payload matching EventTypeConfiguration JSON names.
 * For intercepted HTTP tests — not a production fallback.
 */
export function getEventRequestConfigurationApiFixturePayload(): EventRequestBackendTypeConfigurationDto[] {
  return FIXTURE_EVENTS.map((event) => ({
    value: event.id,
    label: event.label.ar,
    hallQuestion: event.hall.ar,
    decorationsAndGiftsQuestion: SHARED_DECORATION.ar,
    photographersQuestion: SHARED_PHOTOGRAPHY.ar,
  }));
}

export function assertFixtureUsesBackendEnumIds(): void {
  const ids = FIXTURE_EVENTS.map((event) => event.id);
  if (ids.length !== EVENT_REQUEST_BACKEND_EVENT_TYPES.length) {
    throw new Error("Fixture event count mismatch.");
  }
  for (const id of EVENT_REQUEST_BACKEND_EVENT_TYPES) {
    if (!ids.includes(id)) throw new Error(`Fixture missing backend enum ${id}`);
  }
}

/** @deprecated Prefer getEventRequestConfigDevFixture(lang). Arabic snapshot. */
export const EVENT_REQUEST_CONFIG_DEV_FIXTURE =
  getEventRequestConfigDevFixture("ar");
