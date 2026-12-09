"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchAdminSubscriptionOverview } from "@/services/admin-halls";
import type { AdminMarkPaidResult, AdminSubscriptionOwnerGroup } from "@/types/admin-halls";

export function useAdminSubscriptionOverview() {
  const [groups, setGroups] = useState<AdminSubscriptionOwnerGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const loadGenerationRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = ++loadGenerationRef.current;
    setLoading(true);
    setErrorKey(null);
    try {
      const next = await fetchAdminSubscriptionOverview(controller.signal);
      if (generation !== loadGenerationRef.current || controller.signal.aborted) return;
      setGroups(next);
    } catch {
      if (generation !== loadGenerationRef.current || controller.signal.aborted) return;
      setGroups([]);
      setErrorKey("admin.halls.paid.overview.errors.loadFailed");
    } finally {
      if (generation === loadGenerationRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controllerRef.current?.abort();
    };
  }, [load]);

  const applyPaidState = useCallback((result: AdminMarkPaidResult) => {
    setGroups((current) =>
      current.map((group) => ({
        ...group,
        halls: group.halls.map((hall) =>
          hall.hallId === result.hallId
            ? {
                ...hall,
                paymentStatus: result.paymentStatus,
                systemLocked: result.systemLocked,
                adminLocked: result.adminLocked,
                nextBillingDate: result.cycleEnd,
                lastPaymentDate: result.cycleStart,
                daysRemaining: result.daysRemaining,
              }
            : hall,
        ),
      })),
    );
  }, []);

  const applyLockState = useCallback((hallId: string, adminLocked: boolean, systemLocked: boolean) => {
    setGroups((current) =>
      current.map((group) => ({
        ...group,
        halls: group.halls.map((hall) =>
          hall.hallId === hallId ? { ...hall, adminLocked, systemLocked } : hall,
        ),
      })),
    );
  }, []);

  return { groups, loading, errorKey, reload: load, applyPaidState, applyLockState };
}