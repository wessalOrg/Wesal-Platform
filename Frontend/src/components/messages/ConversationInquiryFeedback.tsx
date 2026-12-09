"use client";
import { useT } from "@/i18n";
export default function ConversationInquiryFeedback({ pending = false, error, onRetry }: {
  pending?: boolean; error: string | null; onRetry: () => void;
}) {
  const t = useT();
  if (!pending && !error) return null;
  return <div className="mt-2 max-w-xs text-xs" data-testid="post-inquiry-feedback">
    {pending ? <p role="status" className="text-[var(--wesal-muted)]">{t("posts.inquiry.starting")}</p> : null}
    {error ? <div role="alert" className="text-[#b42318]"><p>{error}</p><button type="button" className="btn-outline mt-1 px-3 py-1" onClick={onRetry} data-testid="post-inquiry-retry">{t("common.retry")}</button></div> : null}
  </div>;
}
