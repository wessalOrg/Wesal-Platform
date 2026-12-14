import api from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import {
  classifyEventRequestSubmitError,
  eventRequestSubmitErrorMessageKey,
  mapEventRequestSubmitFieldErrors,
  normalizeEventRequestSubmitError,
  parseRetryAfterSeconds,
  type EventRequestSubmitErrorPresentation,
  type EventRequestSubmitFieldErrorMap,
  type EventRequestSubmitFieldTarget,
} from "@/lib/event-request-submit-errors";
import {
  EventRequestSubmitPayloadError,
  EventRequestSubmitResponseError,
  mapEventRequestSubmitResponse,
  mapEventRequestSubmitSnapshotToRequest,
} from "@/lib/event-request-submit-map";
import {
  selectedServiceGroupsFromAnswers,
  type EventRequestSubmitResult,
  type EventRequestSubmitSnapshot,
} from "@/types/event-request";

export {
  classifyEventRequestSubmitError,
  eventRequestSubmitErrorMessageKey,
  mapEventRequestSubmitFieldErrors,
  normalizeEventRequestSubmitError,
  parseRetryAfterSeconds,
};
export type {
  EventRequestSubmitErrorPresentation,
  EventRequestSubmitFieldErrorMap,
  EventRequestSubmitFieldTarget,
};

/**
 * Retained for classify/regression compatibility after INT-02.
 * Production submit no longer throws this — the real POST path is wired.
 */
export class EventRequestSubmitUnavailableError extends Error {
  readonly code = "EVENT_REQUEST_SUBMIT_UNAVAILABLE" as const;

  constructor(
    message = "Event request submission endpoint is not available in frontend API contracts yet.",
  ) {
    super(message);
    this.name = "EventRequestSubmitUnavailableError";
  }
}

export type EventRequestSubmitter = (
  snapshot: EventRequestSubmitSnapshot,
) => Promise<EventRequestSubmitResult>;

export type SubmitEventRequestOptions = {
  signal?: AbortSignal;
};

/**
 * Opt-in development mock only. Never a silent production fallback.
 * Enable with NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK=1 outside production.
 */
export function shouldUseEventRequestSubmitDevMock(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK === "1"
  );
}

async function submitEventRequestDevMock(
  snapshot: EventRequestSubmitSnapshot,
): Promise<EventRequestSubmitResult> {
  mapEventRequestSubmitSnapshotToRequest(snapshot);
  await new Promise((resolve) => setTimeout(resolve, 350));
  return {
    id: `dev-submit-mock-${Date.now()}`,
    createdAt: new Date().toISOString(),
    eventTypeLabel: snapshot.eventTypeLabel,
    notifiedGroups: selectedServiceGroupsFromAnswers(snapshot.services),
  };
}

function isCanceledError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  if (code === "ERR_CANCELED") return true;
  const name = (error as { name?: unknown }).name;
  return name === "CanceledError" || name === "AbortError";
}

/**
 * Submits an event request via POST /event-requests on the shared `@/lib/api` client.
 * No automatic retry. Interceptors do not replay POSTs after auth refresh.
 */
export async function submitEventRequest(
  snapshot: EventRequestSubmitSnapshot,
  options: SubmitEventRequestOptions = {},
): Promise<EventRequestSubmitResult> {
  if (shouldUseEventRequestSubmitDevMock()) {
    return submitEventRequestDevMock(snapshot);
  }

  const body = mapEventRequestSubmitSnapshotToRequest(snapshot);

  try {
    const response = await api.post<unknown>("/event-requests", body, {
      signal: options.signal,
      timeout: 8000,
    });

    if (response.status !== 201) {
      throw new EventRequestSubmitResponseError(
        `Expected HTTP 201, received ${response.status}.`,
      );
    }

    return mapEventRequestSubmitResponse(response.data, snapshot);
  } catch (error: unknown) {
    if (error instanceof EventRequestSubmitPayloadError) throw error;
    if (error instanceof EventRequestSubmitResponseError) throw error;
    if (isCanceledError(error)) throw error;
    if (error instanceof ApiError) throw error;
    throw error;
  }
}
