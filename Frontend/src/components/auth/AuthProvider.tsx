"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { AUTH_CHANGE_EVENT, clearAuthSession, getStoredAuth } from "@/lib/auth-storage";
import { clearHelpCenterAccountCache } from "@/lib/help-center-storage";
import { getAccessToken } from "@/lib/auth-token";
import { readAuthenticatedAccount } from "@/lib/authenticated-account";
import { clearStoredAccountType } from "@/lib/account-type";
import { readLocalSession } from "@/lib/local-session";
import { logoutAccount } from "@/services/auth";
import { fetchSession } from "@/services/session";
import { GUEST_SESSION, type SessionState } from "@/types/session";

const GUEST_HOME = "/";

type LogoutOptions = {
  /** Default true. Pass false when clearing a dead session in place (e.g. hall 401). */
  redirect?: boolean;
};

type AuthContextValue = {
  session: SessionState;
  status: "loading" | "ready";
  isLoggingOut: boolean;
  refreshSession: () => Promise<void>;
  logout: (options?: LogoutOptions) => Promise<void>;
  /** Overlay display name so header/forms update before `/session` knows. */
  applyIdentity: (patch: { userName?: string | null }) => void;
  /** Apply login/register identity immediately so the navbar does not wait on `/session`. */
  applyLocalSession: (session?: SessionState) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<SessionState>(GUEST_SESSION);
  const [status, setStatus] = useState<"loading" | "ready">("loading");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const sessionEpochRef = useRef(0);
  const loggingOutRef = useRef(false);
  const mountedRef = useRef(false);
  const validationRef = useRef<AbortController | null>(null);

  const invalidateValidation = useCallback(() => {
    sessionEpochRef.current += 1;
    validationRef.current?.abort();
    validationRef.current = null;
  }, []);

  const applySession = useCallback((next: SessionState, epoch: number) => {
    if (epoch !== sessionEpochRef.current) return;
    setSession(next);
    if (!next.isAuthenticated) setNameOverride(null);
    setStatus("ready");
  }, []);

  const applyLocalSession = useCallback(
    (session?: SessionState) => {
      if (loggingOutRef.current) return;
      invalidateValidation();
      const local = readLocalSession();
      setNameOverride(null);
      applySession(local ? session ?? local : GUEST_SESSION, sessionEpochRef.current);
    },
    [applySession, invalidateValidation],
  );

  const refreshSession = useCallback(async () => {
    if (loggingOutRef.current) return;
    invalidateValidation();
    const epoch = sessionEpochRef.current;
    const account = readAuthenticatedAccount();
    const token = getAccessToken();
    const controller = new AbortController();
    validationRef.current = controller;
    // Yield so a same-turn login/logout can invalidate before /session starts.
    // Two microtasks cover AUTH_CHANGE handlers that schedule a replacement refresh.
    await Promise.resolve();
    await Promise.resolve();
    if (!mountedRef.current || controller.signal.aborted || epoch !== sessionEpochRef.current
      || readAuthenticatedAccount() !== account || getAccessToken() !== token) return;
    const next = await fetchSession(controller.signal);
    if (!mountedRef.current || controller.signal.aborted || epoch !== sessionEpochRef.current
      || readAuthenticatedAccount() !== account || getAccessToken() !== token) return;
    validationRef.current = null;
    applySession(next, epoch);
    if (!next.isAuthenticated && (getAccessToken() || getStoredAuth())) {
      // Notify all account-scoped consumers too; a rejected cached identity must
      // not be available to a remount, local restore, inbox or notification hook.
      clearAuthSession();
    }
  }, [applySession, invalidateValidation]);

  useEffect(() => {
    mountedRef.current = true;
    const local = readLocalSession();
    if (local) {
      applySession(local, ++sessionEpochRef.current);
    } else if (getAccessToken() || getStoredAuth()) {
      // Expired/invalid token with no usable session: drop it so the UI is Guest.
      clearAuthSession();
    }

    void refreshSession();

    return () => {
      mountedRef.current = false;
      invalidateValidation();
    };
  }, [applySession, invalidateValidation, refreshSession]);

  useEffect(() => {
    const syncFromStorage = (event: Event) => {
      if (event instanceof StorageEvent && event.key !== null
        && !["wesal_auth", "wesal-access-token", "wesal_remember_me"].includes(event.key)) return;
      if (loggingOutRef.current) return;
      const local = readLocalSession();
      if (local) {
        applyLocalSession(local);
        void refreshSession();
        return;
      }
      invalidateValidation();
      setNameOverride(null);
      setSession(GUEST_SESSION);
      setStatus("ready");
    };

    window.addEventListener(AUTH_CHANGE_EVENT, syncFromStorage);
    window.addEventListener("storage", syncFromStorage);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, syncFromStorage);
      window.removeEventListener("storage", syncFromStorage);
    };
  }, [applyLocalSession, invalidateValidation, refreshSession]);

  const applyIdentity = useCallback((patch: { userName?: string | null }) => {
    if (patch.userName === undefined) return;
    setNameOverride(patch.userName?.trim() || null);
  }, []);

  const resetToGuest = useCallback(() => {
    clearAuthSession();
    clearHelpCenterAccountCache();
    clearStoredAccountType();
    setNameOverride(null);
    setSession(GUEST_SESSION);
    setStatus("ready");
  }, []);

  /**
   * Any authenticated role (RegisteredUser / HallOwner / Admin) becomes Guest:
   * clear tokens, wipe local identity, then optionally revoke the server session.
   */
  const logout = useCallback(
    async (options?: LogoutOptions) => {
      if (loggingOutRef.current) return;

      loggingOutRef.current = true;
      setIsLoggingOut(true);
      invalidateValidation();

      const token = getAccessToken();
      // Flip UI to Guest immediately so navbar/actions never keep owner/user state.
      resetToGuest();

      try {
        if (token) {
          await logoutAccount(token);
        }
      } catch {
        // Remote logout can fail or 401; local session is already Guest.
      } finally {
        loggingOutRef.current = false;
        setIsLoggingOut(false);
        if (options?.redirect !== false) {
          router.replace(GUEST_HOME);
        }
      }
    },
    [invalidateValidation, resetToGuest, router],
  );

  const viewedSession = useMemo<SessionState>(
    () => ({
      ...session,
      userName: nameOverride ?? session.userName,
    }),
    [nameOverride, session],
  );

  const value = useMemo(
    () => ({
      session: viewedSession,
      status,
      isLoggingOut,
      refreshSession,
      logout,
      applyIdentity,
      applyLocalSession,
    }),
    [viewedSession, status, isLoggingOut, refreshSession, logout, applyIdentity, applyLocalSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    return {
      session: GUEST_SESSION,
      status: "ready",
      isLoggingOut: false,
      refreshSession: async () => undefined,
      logout: async () => undefined,
      applyIdentity: () => undefined,
      applyLocalSession: () => undefined,
    };
  }
  return context;
}
