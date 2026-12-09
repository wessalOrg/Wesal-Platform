"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  fetchAuthenticatedMediaBlob,
  isAuthenticatedMediaPath,
} from "@/services/authenticated-media";
import { resolveMediaUrl } from "@/lib/hall-media-url";

type AuthenticatedApiImageProps = {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  /** Shown while loading or when the image cannot be resolved. */
  fallback?: ReactNode;
  loadingFallback?: ReactNode;
  /** Opt in to showing the fallback when a directly loaded image fails. */
  showErrorFallback?: boolean;
  loading?: "lazy" | "eager";
};

/**
 * Renders media URLs for Wesal cards.
 * Public offer/post image routes and `/uploads` use a normal `<img src>`
 * (browser parallel fetch + cache). Only paths marked as auth-gated still go
 * through the axios blob helper.
 */
export default function AuthenticatedApiImage({
  src,
  alt = "",
  className,
  fallback = null,
  loadingFallback = fallback,
  showErrorFallback = false,
  loading = "lazy",
}: AuthenticatedApiImageProps) {
  const resolved = resolveMediaUrl(src);
  const needsAuth = isAuthenticatedMediaPath(resolved || src);
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [trackedPath, setTrackedPath] = useState(resolved);

  if (trackedPath !== resolved) {
    setTrackedPath(resolved);
    setBlobSrc(null);
    setFailed(false);
  }

  useEffect(() => {
    if (!needsAuth || !resolved) return;

    let cancelled = false;
    let objectUrl: string | null = null;

    void fetchAuthenticatedMediaBlob(resolved)
      .then((url) => {
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (!url) {
          setFailed(true);
          setBlobSrc(null);
          return;
        }
        objectUrl = url;
        setBlobSrc(url);
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setBlobSrc(null);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [needsAuth, resolved]);

  if (!resolved) return <>{fallback}</>;
  if (failed && showErrorFallback) return <>{fallback}</>;

  if (!needsAuth) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={resolved} alt={alt} className={className} loading={loading}
        onError={showErrorFallback ? () => setFailed(true) : undefined} />
    );
  }

  if (!blobSrc || failed) return <>{failed ? fallback : loadingFallback}</>;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={blobSrc} alt={alt} className={className} loading={loading}
      onError={showErrorFallback ? () => setFailed(true) : undefined} />
  );
}
