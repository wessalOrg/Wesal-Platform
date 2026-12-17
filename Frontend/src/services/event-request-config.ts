import api from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { getEventRequestConfigDevFixture } from "@/lib/event-request-config-fixture";
import {
  EventRequestConfigMalformedError,
  mapEventRequestConfigurationResponse,
} from "@/lib/event-request-config-map";
import type { UiLang } from "@/i18n/types";
import type { EventRequestConfig } from "@/types/event-request";

/**
 * Raised when the configuration endpoint cannot be used (transport / HTTP).
 * Distinct from malformed payload validation failures.
 */
export class EventRequestConfigUnavailableError extends Error {
  readonly code = "EVENT_REQUEST_CONFIG_UNAVAILABLE" as const;

  constructor(message = "Event request configuration is temporarily unavailable.") {
    super(message);
    this.name = "EventRequestConfigUnavailableError";
  }
}

export type EventRequestConfigFetcher = (
  options?: FetchEventRequestConfigOptions,
) => Promise<EventRequestConfig>;

export type FetchEventRequestConfigOptions = {
  /**
   * Used only by the opt-in development fixture for bilingual UI testing.
   * The live configuration API currently returns Arabic labels/questions only.
   */
  lang?: UiLang;
  signal?: AbortSignal;
};

/**
 * Opt-in development fixture only. Production builds never receive this path
 * unless an explicit non-production env flag is set at runtime.
 */
export function shouldUseEventRequestConfigDevFixture(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE === "1"
  );
}

/**
 * Loads Event Request configuration from GET /event-requests/configuration.
 *
 * Confirmed backend contract (AllowAnonymous):
 * EventTypeConfiguration { value, label, hallQuestion, decorationAndGiftsQuestion, photographersQuestion }
 *
 * Live responses remain Arabic. The landing form localizes known event types for English UI.
 */
export async function fetchEventRequestConfig(
  options: FetchEventRequestConfigOptions = {},
): Promise<EventRequestConfig> {
  if (shouldUseEventRequestConfigDevFixture()) {
    return structuredClone(getEventRequestConfigDevFixture(options.lang ?? "ar"));
  }

  try {
    const { data } = await api.get<unknown>("/event-requests/configuration", {
      signal: options.signal,
      // Anonymous endpoint: never treat failure as an auth-gate redirect trigger.
      // Token may still be attached by the shared client when present; that is harmless.
      timeout: 8000,
    });
    return mapEventRequestConfigurationResponse(data);
  } catch (error: unknown) {
    if (error instanceof EventRequestConfigMalformedError) throw error;
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "ERR_CANCELED"
    ) {
      throw error;
    }
    // Local/dev: keep the landing form usable when the API is down.
    if (process.env.NODE_ENV !== "production") {
      return structuredClone(getEventRequestConfigDevFixture(options.lang ?? "ar"));
    }
    if (error instanceof ApiError) {
      throw new EventRequestConfigUnavailableError(
        "Could not load event request configuration from the server.",
      );
    }
    throw new EventRequestConfigUnavailableError(
      "Could not load event request configuration from the server.",
    );
  }
}

export { EventRequestConfigMalformedError };
