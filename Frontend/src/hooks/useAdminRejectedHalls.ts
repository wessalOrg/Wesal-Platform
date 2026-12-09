"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchAdminRejectedHalls } from "@/services/admin-halls";
import type { AdminHallPage } from "@/lib/admin-halls-mapper";

const EMPTY_PAGE: AdminHallPage = {
  items: [],
  page: 1,
  pageSize: 10,
  totalCount: 0,
  totalPages: 0,
};

export function useAdminRejectedHalls() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<AdminHallPage>(EMPTY_PAGE);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const load = useCallback(async (requestedPage: number, isCurrent: () => boolean) => {
    setLoading(true);
    setErrorKey(null);
    try {
      const next = await fetchAdminRejectedHalls(requestedPage);
      if (!isCurrent()) return;
      if (next.items.length === 0 && requestedPage > 1 && next.totalPages > 0 && requestedPage > next.totalPages) {
        setPage(next.totalPages);
        return;
      }
      setResult(next);
    } catch {
      if (!isCurrent()) return;
      setResult(EMPTY_PAGE);
      setErrorKey("admin.halls.rejected.errors.loadFailed");
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const isCurrent = () => active;
    const timer = window.setTimeout(() => {
      void load(page, isCurrent);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [load, page]);

  return {
    halls: result.items,
    page: result.page,
    totalPages: result.totalPages,
    loading,
    errorKey,
    reload: () => {
      void load(page, () => true);
    },
    goToPage: setPage,
  };
}
