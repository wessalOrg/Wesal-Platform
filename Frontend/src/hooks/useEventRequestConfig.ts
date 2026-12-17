"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUiLang } from "@/components/layout/LanguageProvider";
import {
  EventRequestConfigMalformedError,
  EventRequestConfigUnavailableError,
  fetchEventRequestConfig,
  type EventRequestConfigFetcher,
  type FetchEventRequestConfigOptions,
} from "@/services/event-request-config";
import { localizeEventRequestConfig } from "@/lib/event-request-config-locale";
import type { EventRequestConfig } from "@/types/event-request";

export type EventRequestConfigStatus =
  | "loading"
  | "ready"
  | "empty"
  | "error";

type UseEventRequestConfigOptions = {
  fetcher?: EventRequestConfigFetcher;
};

type UseEventRequestConfigResult = {
  status: EventRequestConfigStatus;
  config: EventRequestConfig | null;
  errorCode: "unavailable" | "failed" | "malformed" | null;
  reload: () => void;
};

export function useEventRequestConfig(
  options: UseEventRequestConfigOptions = {},
): UseEventRequestConfigResult {
  const lang = useUiLang();
  const defaultFetcher = useMemo<EventRequestConfigFetcher>(
    () => (fetchOptions?: FetchEventRequestConfigOptions) =>
      fetchEventRequestConfig({ ...fetchOptions, lang }),
    [lang],
  );
  const fetcher = options.fetcher ?? defaultFetcher;
  const [status, setStatus] = useState<EventRequestConfigStatus>("loading");
  const [config, setConfig] = useState<EventRequestConfig | null>(null);
  const [errorCode, setErrorCode] = useState<
    "unavailable" | "failed" | "malformed" | null
  >(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestIdRef = useRef(0);

  const reload = useCallback(() => {
    setStatus("loading");
    setErrorCode(null);
    setReloadKey((key) => key + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    void fetcher({ signal: controller.signal, lang })
      .then((next) => {
        if (!active || requestId !== requestIdRef.current) return;
        const eventTypes = Array.isArray(next.eventTypes) ? next.eventTypes : [];
        if (eventTypes.length === 0) {
          setConfig({ eventTypes: [] });
          setStatus("empty");
          return;
        }
        setConfig({ eventTypes });
        setStatus("ready");
        setErrorCode(null);
      })
      .catch((error: unknown) => {
        if (!active || requestId !== requestIdRef.current) return;
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          (error as { code?: string }).code === "ERR_CANCELED"
        ) {
          return;
        }
        setConfig(null);
        setStatus("error");
        if (error instanceof EventRequestConfigMalformedError) {
          setErrorCode("malformed");
        } else if (error instanceof EventRequestConfigUnavailableError) {
          setErrorCode("unavailable");
        } else {
          setErrorCode("failed");
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [fetcher, reloadKey, lang]);

  const localizedConfig = useMemo(
    () => (config ? localizeEventRequestConfig(config, lang) : null),
    [config, lang],
  );

  return { status, config: localizedConfig, errorCode, reload };
}
