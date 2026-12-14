"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import ConsultDateField from "@/components/home/ConsultDateField";
import EventRequestServiceQuestions from "@/components/home/event-request/EventRequestServiceQuestions";
import EventRequestSuccess from "@/components/home/event-request/EventRequestSuccess";
import EventRequestTypePicker from "@/components/home/event-request/EventRequestTypePicker";
import { useUiLang } from "@/components/layout/LanguageProvider";
import { useAuthenticatedRequestScope } from "@/hooks/useAuthenticatedRequestScope";
import { useEventRequestConfig } from "@/hooks/useEventRequestConfig";
import { useT } from "@/i18n";
import {
  formatEventRequestDateOnly,
  resolveEventRequestQuestions,
  todayLocalIsoDate,
  toLocalIsoDate,
  validateEventRequestForm,
} from "@/lib/event-request-validation";
import {
  eventRequestSubmitErrorMessageKey,
  normalizeEventRequestSubmitError,
  submitEventRequest,
  type EventRequestSubmitFieldErrorMap,
  type EventRequestSubmitFieldTarget,
  type EventRequestSubmitter,
} from "@/services/event-request-submit";
import {
  createEmptyServiceAnswers,
  type EventRequestFieldKey,
  type EventRequestFormValues,
  type EventRequestServiceQuestionKey,
  type EventRequestSubmitResult,
  type EventRequestSubmitSnapshot,
  type EventRequestSubmitStatus,
  type EventRequestValidationResult,
} from "@/types/event-request";

const INITIAL_VALUES: EventRequestFormValues = {
  fullName: "",
  eventDate: "",
  eventTypeId: null,
  services: createEmptyServiceAnswers(),
};

type EventRequestFormProps = {
  /** Injectable for tests; production uses submitEventRequest. */
  submitter?: EventRequestSubmitter;
};

export default function EventRequestForm(props: EventRequestFormProps = {}) {
  const { submitter } = props;
  const t = useT();
  const lang = useUiLang();
  const { session, status: authStatus } = useAuth();
  const { status, config, errorCode, reload } = useEventRequestConfig();
  /** Injectable submitters own auth/transport; production path enforces RegisteredUser. */
  const usesInjectedSubmitter = Boolean(submitter);
  const authGateEnabled = !usesInjectedSubmitter;
  const { isCurrent } = useAuthenticatedRequestScope(
    authGateEnabled && authStatus === "ready" && session.isAuthenticated,
    `${session.role ?? ""}:${session.userName ?? ""}`,
  );
  const [values, setValues] = useState<EventRequestFormValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<
    Partial<Record<EventRequestFieldKey | "services", boolean>>
  >({});
  const [submitStatus, setSubmitStatus] = useState<EventRequestSubmitStatus>("idle");
  const [submitErrorKey, setSubmitErrorKey] = useState<string | null>(null);
  const [serverFieldErrors, setServerFieldErrors] =
    useState<EventRequestSubmitFieldErrorMap>({});
  const [successSnapshot, setSuccessSnapshot] =
    useState<EventRequestSubmitSnapshot | null>(null);
  const [successResult, setSuccessResult] = useState<EventRequestSubmitResult | null>(null);
  const [todayIso, setTodayIso] = useState(todayLocalIsoDate);

  const inFlightRef = useRef(false);
  const submitRequestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const fullNameInputRef = useRef<HTMLInputElement>(null);
  const newRequestRef = useRef<HTMLButtonElement>(null);
  const runSubmit = submitter ?? submitEventRequest;
  const [submitOwnerKey, setSubmitOwnerKey] = useState<string | null>(null);

  const currentOwnerKey =
    authStatus === "ready" && session.isAuthenticated && session.role
      ? `${session.role}:${session.userName ?? ""}`
      : null;
  const ownsSubmitResult =
    !authGateEnabled ||
    (submitOwnerKey !== null &&
      currentOwnerKey !== null &&
      submitOwnerKey === currentOwnerKey &&
      session.role === "RegisteredUser");
  const effectiveSubmitStatus =
    (submitStatus === "submitting" || submitStatus === "success") && !ownsSubmitResult
      ? "idle"
      : submitStatus;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    function refreshToday() {
      setTodayIso(todayLocalIsoDate());
    }
    refreshToday();
    window.addEventListener("focus", refreshToday);
    document.addEventListener("visibilitychange", refreshToday);
    const intervalId = window.setInterval(refreshToday, 60_000);
    return () => {
      window.removeEventListener("focus", refreshToday);
      document.removeEventListener("visibilitychange", refreshToday);
      window.clearInterval(intervalId);
    };
  }, []);

  const availableIds = useMemo(
    () => new Set((config?.eventTypes ?? []).map((type) => type.id)),
    [config],
  );

  // Invalidate vanished event-type selections without a sync setState-in-effect.
  const activeEventTypeId =
    values.eventTypeId && (status !== "ready" || availableIds.has(values.eventTypeId))
      ? values.eventTypeId
      : null;

  const selectedType = useMemo(
    () =>
      config?.eventTypes.find((type) => type.id === activeEventTypeId) ?? null,
    [config, activeEventTypeId],
  );

  const questions = useMemo(
    () => resolveEventRequestQuestions(selectedType),
    [selectedType],
  );

  const valuesForValidation = useMemo(
    () =>
      activeEventTypeId === values.eventTypeId
        ? values
        : { ...values, eventTypeId: activeEventTypeId },
    [values, activeEventTypeId],
  );

  const validation: EventRequestValidationResult = useMemo(
    () => validateEventRequestForm(valuesForValidation, availableIds, questions),
    [valuesForValidation, availableIds, questions],
  );

  const configAllowsSubmit = status === "ready" && Boolean(config) && questions !== null;
  const canSubmit =
    validation.isReady &&
    configAllowsSubmit &&
    effectiveSubmitStatus !== "submitting";

  function markTouched(field: EventRequestFieldKey | "services") {
    setTouched((current) => ({ ...current, [field]: true }));
  }

  function clearServerFieldError(...targets: EventRequestSubmitFieldTarget[]) {
    setServerFieldErrors((current) => {
      let changed = false;
      const next = { ...current };
      for (const target of targets) {
        if (next[target]) {
          delete next[target];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }

  function visibleFieldError(field: EventRequestFieldKey): string | null {
    const serverKey = serverFieldErrors[field];
    if (serverKey) return t(serverKey);
    if (!touched[field]) return null;
    const key = validation.fieldErrors[field];
    return key ? t(key) : null;
  }

  const fullNameError = visibleFieldError("fullName");
  const eventDateError = visibleFieldError("eventDate");
  const eventTypeError = visibleFieldError("eventTypeId");
  const servicesServerKey =
    serverFieldErrors.services ||
    serverFieldErrors.hall ||
    serverFieldErrors.decoration_gifts ||
    serverFieldErrors.photography ||
    null;
  const servicesError = servicesServerKey
    ? t(servicesServerKey)
    : touched.services && validation.servicesError
      ? t(validation.servicesError)
      : null;
  const showQuestions = Boolean(activeEventTypeId) && status === "ready";
  const formLocked = effectiveSubmitStatus === "submitting";

  function focusFirstInvalid(
    nextValidation: EventRequestValidationResult,
    nextServerErrors: Partial<
      Record<EventRequestFieldKey | EventRequestServiceQuestionKey | "services", string>
    > = {},
  ) {
    queueMicrotask(() => {
      if (nextServerErrors.fullName || nextValidation.fieldErrors.fullName) {
        fullNameInputRef.current?.focus();
        return;
      }
      if (nextServerErrors.eventDate || nextValidation.fieldErrors.eventDate) {
        document.getElementById("event-request-date")?.focus();
        return;
      }
      if (nextServerErrors.eventTypeId || nextValidation.fieldErrors.eventTypeId) {
        const selected = values.eventTypeId
          ? document.querySelector<HTMLElement>(
              `[data-testid="event-request-type-${values.eventTypeId}"]`,
            )
          : document.querySelector<HTMLElement>('[data-testid^="event-request-type-"]');
        selected?.focus();
        return;
      }
      if (
        nextServerErrors.services ||
        nextServerErrors.hall ||
        nextServerErrors.decoration_gifts ||
        nextServerErrors.photography ||
        nextValidation.servicesError
      ) {
        document
          .querySelector<HTMLElement>('[data-testid="event-request-service-hall-yes"]')
          ?.focus();
      }
    });
  }

  function resetForm() {
    setValues(INITIAL_VALUES);
    setTouched({});
    setSubmitStatus("idle");
    setSubmitErrorKey(null);
    setServerFieldErrors({});
    setSuccessSnapshot(null);
    setSuccessResult(null);
    setSubmitOwnerKey(null);
    inFlightRef.current = false;
    setTodayIso(todayLocalIsoDate());
    queueMicrotask(() => fullNameInputRef.current?.focus());
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({
      fullName: true,
      eventDate: true,
      eventTypeId: true,
      services: true,
    });
    setSubmitErrorKey(null);
    setServerFieldErrors({});

    // Revalidate with a fresh "today" boundary at submit time.
    const now = new Date();
    setTodayIso(toLocalIsoDate(now));
    const submitValues =
      activeEventTypeId === values.eventTypeId
        ? values
        : { ...values, eventTypeId: activeEventTypeId };
    const latestValidation = validateEventRequestForm(
      submitValues,
      availableIds,
      questions,
      now,
    );
    if (
      !latestValidation.isReady ||
      status !== "ready" ||
      !config ||
      !questions ||
      !activeEventTypeId ||
      !selectedType
    ) {
      focusFirstInvalid(latestValidation);
      return;
    }
    if (effectiveSubmitStatus === "submitting") return;
    if (inFlightRef.current && ownsSubmitResult) return;

    if (authGateEnabled) {
      if (authStatus !== "ready" || !session.isAuthenticated) {
        setSubmitStatus("error");
        setSubmitErrorKey(eventRequestSubmitErrorMessageKey("unauthorized"));
        return;
      }
      if (session.role !== "RegisteredUser") {
        setSubmitStatus("error");
        setSubmitErrorKey(eventRequestSubmitErrorMessageKey("forbidden"));
        return;
      }
    }

    const snapshot: EventRequestSubmitSnapshot = {
      fullName: values.fullName.trim(),
      eventDate: values.eventDate,
      eventTypeId: activeEventTypeId,
      eventTypeLabel: selectedType.label,
      services: { ...values.services },
    };

    inFlightRef.current = true;
    const requestId = ++submitRequestIdRef.current;
    setSubmitOwnerKey(
      authGateEnabled
        ? `${session.role}:${session.userName ?? ""}`
        : "injected",
    );
    setSubmitStatus("submitting");

    try {
      const result = await runSubmit(snapshot);
      if (!mountedRef.current || requestId !== submitRequestIdRef.current) return;
      if (authGateEnabled && !isCurrent()) return;
      setSuccessSnapshot(snapshot);
      setSuccessResult(result);
      setSubmitStatus("success");
      queueMicrotask(() => newRequestRef.current?.focus());
    } catch (error) {
      if (!mountedRef.current || requestId !== submitRequestIdRef.current) return;
      if (authGateEnabled && !isCurrent()) return;
      const presentation = normalizeEventRequestSubmitError(error);
      setSubmitStatus("error");
      setSubmitErrorKey(
        presentation.showFormLevelMessage ? presentation.messageKey : null,
      );
      setServerFieldErrors(presentation.fieldErrors);
      if (
        presentation.kind === "validation" ||
        Object.keys(presentation.fieldErrors).length > 0
      ) {
        focusFirstInvalid(latestValidation, presentation.fieldErrors);
      }
    } finally {
      if (requestId === submitRequestIdRef.current) {
        inFlightRef.current = false;
      }
    }
  }

  if (effectiveSubmitStatus === "success" && successSnapshot && ownsSubmitResult) {
    return (
      <EventRequestSuccess
        snapshot={successSnapshot}
        notifiedGroups={successResult?.notifiedGroups}
        onNewRequest={resetForm}
        newRequestRef={newRequestRef}
      />
    );
  }

  return (
    <form
      className="event-request-form"
      data-testid="event-request-form"
      data-ready={canSubmit ? "true" : "false"}
      data-submit-status={effectiveSubmitStatus}
      aria-label={t("home.eventRequest.formLandmark")}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      noValidate
    >
      <div className="event-request-fields">
        <div className="event-request-field">
          <label className="event-request-label" htmlFor="event-request-full-name">
            {t("home.eventRequest.fullNameLabel")}
            <span aria-hidden="true"> *</span>
          </label>
          <div className="event-request-input-shell">
            <span className="event-request-input-icon" aria-hidden="true">
              <PersonIcon />
            </span>
            <input
              ref={fullNameInputRef}
              id="event-request-full-name"
              name="fullName"
              type="text"
              autoComplete="name"
              className="event-request-input"
              placeholder={t("home.eventRequest.fullNamePlaceholder")}
              value={values.fullName}
              disabled={formLocked}
              required
              aria-required="true"
              aria-invalid={Boolean(fullNameError)}
              aria-describedby={fullNameError ? "event-request-full-name-error" : undefined}
              data-testid="event-request-full-name"
              onChange={(event) => {
                clearServerFieldError("fullName");
                setValues((current) => ({ ...current, fullName: event.target.value }));
              }}
              onBlur={() => markTouched("fullName")}
            />
          </div>
          {fullNameError ? (
            <p
              id="event-request-full-name-error"
              className="event-request-field-error"
              role="alert"
            >
              {fullNameError}
            </p>
          ) : null}
        </div>

        <div className="event-request-field">
          <label className="event-request-label" id="event-request-date-label" htmlFor="event-request-date">
            {t("home.eventRequest.eventDateLabel")}
            <span aria-hidden="true"> *</span>
          </label>
          <div className="event-request-input-shell event-request-input-shell--date">
            <span className="event-request-input-icon" aria-hidden="true">
              <CalendarGlyph />
            </span>
            <ConsultDateField
              id="event-request-date"
              value={values.eventDate}
              minDate={todayIso}
              placeholder={t("home.eventRequest.eventDatePlaceholder")}
              triggerClassName="event-request-date-trigger"
              testId="event-request-date"
              aria-label={t("home.eventRequest.eventDateLabel")}
              aria-describedby={
                eventDateError ? "event-request-date-error" : undefined
              }
              disabled={formLocked}
              formatValue={(date) =>
                formatEventRequestDateOnly(toLocalIsoDate(date), lang === "en" ? "en" : "ar") ??
                toLocalIsoDate(date)
              }
              onChange={(next) => {
                clearServerFieldError("eventDate");
                setValues((current) => ({ ...current, eventDate: next }));
                markTouched("eventDate");
              }}
              onBlur={() => markTouched("eventDate")}
            />
          </div>
          {eventDateError ? (
            <p
              id="event-request-date-error"
              className="event-request-field-error"
              role="alert"
            >
              {eventDateError}
            </p>
          ) : null}
        </div>
      </div>

      <div className="event-request-type-block">
        <p className="event-request-label" id="event-request-type-label">
          {t("home.eventRequest.eventTypeLabel")}
          <span aria-hidden="true"> *</span>
        </p>

        {status === "loading" ? (
          <div
            className="event-request-config-loading"
            data-testid="event-request-config-loading"
            role="status"
            aria-live="polite"
            aria-busy="true"
          >
            <span className="sr-only">{t("home.eventRequest.config.loading")}</span>
            <div className="event-request-type-grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="event-request-type-skeleton" />
              ))}
            </div>
          </div>
        ) : null}

        {status === "error" ? (
          <div
            className="event-request-config-state event-request-config-state--error"
            data-testid="event-request-config-error"
            role="alert"
          >
            <p>
              {errorCode === "unavailable"
                ? t("home.eventRequest.config.unavailable")
                : errorCode === "malformed"
                  ? t("home.eventRequest.config.malformed")
                  : t("home.eventRequest.config.error")}
            </p>
            <button
              type="button"
              className="event-request-retry"
              data-testid="event-request-config-retry"
              onClick={reload}
            >
              {t("home.eventRequest.config.retry")}
            </button>
          </div>
        ) : null}

        {status === "empty" ? (
          <div
            className="event-request-config-state"
            data-testid="event-request-config-empty"
            role="status"
          >
            {t("home.eventRequest.config.empty")}
          </div>
        ) : null}

        {status === "ready" && config ? (
          <fieldset disabled={formLocked} className="event-request-type-fieldset">
            <EventRequestTypePicker
              types={config.eventTypes}
              value={activeEventTypeId}
              invalid={Boolean(eventTypeError)}
              required
              errorId={eventTypeError ? "event-request-type-error" : undefined}
              onChange={(eventTypeId) => {
                clearServerFieldError("eventTypeId");
                setValues((current) => ({ ...current, eventTypeId }));
                markTouched("eventTypeId");
              }}
              onBlur={() => markTouched("eventTypeId")}
            />
          </fieldset>
        ) : null}

        {eventTypeError ? (
          <p
            id="event-request-type-error"
            className="event-request-field-error"
            role="alert"
          >
            {eventTypeError}
          </p>
        ) : null}
      </div>

      {showQuestions && questions ? (
        <fieldset disabled={formLocked} className="event-request-services-fieldset">
          <EventRequestServiceQuestions
            questions={questions}
            answers={values.services}
            invalid={Boolean(servicesError)}
            required
            errorId={servicesError ? "event-request-services-error" : undefined}
            onChange={(key: EventRequestServiceQuestionKey, answer) => {
              clearServerFieldError(key, "services");
              setValues((current) => ({
                ...current,
                services: { ...current.services, [key]: answer },
              }));
              markTouched("services");
            }}
            onBlur={() => markTouched("services")}
          />
        </fieldset>
      ) : null}

      {showQuestions && !questions ? (
        <div
          className="event-request-config-state event-request-config-state--error"
          data-testid="event-request-questions-unavailable"
          role="alert"
        >
          {t("home.eventRequest.errors.questionsUnavailable")}
        </div>
      ) : null}

      {servicesError ? (
        <p
          id="event-request-services-error"
          className="event-request-field-error"
          role="alert"
          data-testid="event-request-services-error"
        >
          {servicesError}
        </p>
      ) : null}

      {effectiveSubmitStatus === "error" && submitErrorKey ? (
        <div
          className="event-request-submit-error"
          role="alert"
          data-testid="event-request-submit-error"
        >
          <p>{t(submitErrorKey)}</p>
        </div>
      ) : null}

      <button
        type="submit"
        className="event-request-submit"
        data-testid="event-request-submit"
        disabled={!canSubmit}
        aria-busy={effectiveSubmitStatus === "submitting" || undefined}
        aria-disabled={!canSubmit}
      >
        {effectiveSubmitStatus === "submitting" ? (
          <>
            <span className="event-request-submit-spinner" aria-hidden="true" />
            <span>{t("home.eventRequest.submit.loading")}</span>
          </>
        ) : (
          <>
            <span aria-hidden="true" className="event-request-submit-icon">
              <SendEventRequestIcon />
            </span>
            <span>{t("home.eventRequest.submit.label")}</span>
          </>
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {submitStatus === "submitting" ? t("home.eventRequest.submit.loading") : ""}
      </span>
    </form>
  );
}

function SendEventRequestIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.4 11.2 20.2 3.6c.7-.3 1.4.4 1.1 1.1l-7.6 16.8c-.3.7-1.3.6-1.5-.2l-1.7-6.4-6.4-1.7c-.8-.2-.9-1.2-.2-1.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="m10.5 13.5 3.2-3.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M5.5 18.5c1.4-3 3.6-4.5 6.5-4.5s5.1 1.5 6.5 4.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CalendarGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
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

export type { EventRequestValidationResult };
