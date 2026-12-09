"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useHydrated } from "@/hooks/useHydrated";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  applyDocumentLanguage,
  DEFAULT_UI_LANG,
  getStoredUiLang,
  notifyUiLangChange,
  setStoredUiLang,
  syncDocumentTitle,
  type UiLang,
} from "@/lib/language";
import {
  fetchLanguagePreference,
  updateLanguagePreference,
} from "@/services/language";

type LanguageContextValue = {
  lang: UiLang;
  status: "loading" | "ready";
  setLanguage: (next: UiLang) => Promise<void>;
  toggleLanguage: () => Promise<void>;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { session, status: authStatus } = useAuth();
  const [lang, setLang] = useState<UiLang>(DEFAULT_UI_LANG);
  const hydrated = useHydrated();
  const [initialized, setInitialized] = useState(false);
  const status: LanguageContextValue["status"] = hydrated ? "ready" : "loading";
  if (hydrated && !initialized) {
    setInitialized(true);
    setLang(getStoredUiLang());
  }

  const applyLanguage = useCallback((next: UiLang) => {
    setLang(next);
    setStoredUiLang(next);
    applyDocumentLanguage(next);
    notifyUiLangChange();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    setStoredUiLang(lang);
    applyDocumentLanguage(lang);
    notifyUiLangChange();
  }, [hydrated, lang]);

  // Next.js metadata can rewrite <title> after hydration; keep UI-lang title sticky.
  useEffect(() => {
    if (!hydrated || typeof document === "undefined") return;
    syncDocumentTitle(lang);
    const titleEl = document.querySelector("title");
    if (!titleEl) return;
    const mo = new MutationObserver(() => syncDocumentTitle(lang));
    mo.observe(titleEl, { childList: true, characterData: true, subtree: true });
    const retry = window.setTimeout(() => syncDocumentTitle(lang), 0);
    return () => {
      mo.disconnect();
      window.clearTimeout(retry);
    };
  }, [hydrated, lang]);

  useEffect(() => {
    if (authStatus !== "ready" || !session.isAuthenticated) return;

    let active = true;

    void (async () => {
      const preferred = await fetchLanguagePreference();
      if (!active || !preferred) return;
      if (preferred === getStoredUiLang()) return;
      applyLanguage(preferred);
    })();

    return () => {
      active = false;
    };
  }, [authStatus, session.isAuthenticated, applyLanguage]);

  const setLanguage = useCallback(
    async (next: UiLang) => {
      applyLanguage(next);
      if (session.isAuthenticated) {
        await updateLanguagePreference(next);
      }
    },
    [applyLanguage, session.isAuthenticated],
  );

  const toggleLanguage = useCallback(async () => {
    await setLanguage(lang === "ar" ? "en" : "ar");
  }, [lang, setLanguage]);

  const value = useMemo(
    () => ({ lang, status, setLanguage, toggleLanguage }),
    [lang, status, setLanguage, toggleLanguage],
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) {
    return {
      lang: DEFAULT_UI_LANG,
      status: "ready",
      setLanguage: async () => undefined,
      toggleLanguage: async () => undefined,
    };
  }
  return context;
}

/** Compatibility hook used by Navbar and other UI copy. */
export function useUiLang(): UiLang {
  return useLanguage().lang;
}
