"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useT } from "@/i18n";
import { contentInquiryTarget } from "@/lib/conversation-mapper";
import { professionalOfferPath } from "@/lib/offer-links";
import { OfferDetailsDialog } from "@/components/offers/ProfessionalOfferDetails";
import { readAuthenticatedAccount, serverAuthenticatedAccount, subscribeAuthenticatedAccount } from "@/lib/authenticated-account";
import type { MessageContextCard } from "@/types/messages";

type ProductInquiryCardProps = {
  context: MessageContextCard;
  className?: string;
  /** Compact inline bubble card vs larger sidebar-style card. */
  variant?: "inline" | "panel" | "compact";
  historical?: boolean;
};

/** Pinned post/offer preview when a chat was started from an inquiry (Section 13.2 / Figma). */
export default function ProductInquiryCard({
  context,
  className = "",
  variant = "inline",
  historical = false,
}: ProductInquiryCardProps) {
  const t = useT();
  const account = useSyncExternalStore(subscribeAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount);
  const [opened, setOpened] = useState<{ account: typeof account; id: string } | null>(null);
  const title = context.contextTitle?.trim() || t("messages.inquiry.untitled");
  const text = context.contextText?.trim() || "";
  const imageUrl = context.contextImageUrl?.trim() || null;
  const target = contentInquiryTarget(context);
  const href = target?.kind === "post" ? `/posts/${encodeURIComponent(target.id)}`
    : target ? professionalOfferPath(target.id) : null;
  const isPost = target?.kind === "post";
  const contentLabel = isPost
    ? t("messages.linkedPost.badge")
    : target?.kind === "offer"
      ? t("messages.inquiry.offer")
      : t("messages.inquiry.item");
  const kindLabel = historical ? `${t("messages.inquiry.historical")} · ${contentLabel}` : contentLabel;
  const viewLabel = isPost
    ? t("messages.linkedPost.view")
    : t("messages.inquiry.viewItem");
  const unavailable = context.contextItemAvailable === false;
  const panel = variant === "panel";

  const body = variant === "compact" ? (
    <article
      className={`flex min-w-0 items-center gap-2 overflow-hidden rounded-xl border border-[var(--wesal-border)] bg-white/80 p-2 ${className}`}
      data-testid={historical ? "historical-inquiry-card" : "product-inquiry-card"}
      data-post-id={context.contextPostId ?? undefined}
      data-offer-id={context.contextOfferId ?? undefined}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="text-[0.65rem] font-bold text-[var(--wesal-maroon)]">{kindLabel}</p>
        <p className="truncate text-xs leading-5 text-[var(--wesal-text)]">{text || title}</p>
        {unavailable ? (
          <p className="text-[0.65rem] text-[var(--wesal-muted)]">{t("messages.inquiry.unavailable")}</p>
        ) : null}
      </div>
      {href && !unavailable ? <span className="shrink-0 text-[var(--wesal-maroon)]"><ArrowIcon /></span> : null}
    </article>
  ) : (
    <article
      className={`overflow-hidden rounded-2xl border border-[var(--wesal-border)] bg-[#f5f1ed] ${
        panel ? "shadow-[0_10px_24px_rgba(90,55,45,0.08)]" : ""
      } ${className}`}
      data-testid={historical ? "historical-inquiry-card" : "product-inquiry-card"}
      data-post-id={context.contextPostId ?? undefined}
      data-offer-id={context.contextOfferId ?? undefined}
    >
      {panel && imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-36 w-full object-cover" />
      ) : null}
      <div className={`flex min-w-0 items-stretch gap-3 ${panel ? "p-3" : "p-0"}`}>
        {!panel ? (
          <div className="relative h-[4.25rem] w-[4.25rem] shrink-0 bg-[var(--wesal-pink-soft)]">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-[0.65rem] font-semibold text-[var(--wesal-maroon)]">
                {kindLabel}
              </span>
            )}
          </div>
        ) : null}
        <div className={`min-w-0 flex-1 ${panel ? "" : "py-2 pe-3"}`}>
          <p className="text-[0.65rem] font-bold text-[var(--wesal-gold)]">{kindLabel}</p>
          <h3 className="mt-0.5 line-clamp-2 text-sm font-bold text-[var(--wesal-text)]">
            {title}
          </h3>
          {text && panel ? (
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--wesal-muted)]">
              {text}
            </p>
          ) : null}
          {unavailable ? (
            <p className="mt-1 text-[0.65rem] font-semibold text-[#a86267]">
              {t("messages.inquiry.unavailable")}
            </p>
          ) : href ? (
            <span className="mt-1.5 inline-flex items-center gap-1 text-[0.7rem] font-bold text-[var(--wesal-maroon)]">
              {viewLabel}
              <ArrowIcon />
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );

  if (!href || unavailable) return body;

  return (
    <><Link
      href={href}
      aria-label={historical ? kindLabel : variant === "compact" ? viewLabel : undefined}
      className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wesal-maroon)]"
      onClick={event => {
        if (target?.kind !== "offer" || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); setOpened({ account, id: target.id });
      }}
    >
      {body}
    </Link>{opened?.account === account && opened?.id === target?.id && target?.kind === "offer" ? <OfferDetailsDialog key={target.id} offerId={target.id} onClose={() => setOpened(null)} /> : null}</>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3 w-3 rtl:rotate-180" fill="none" aria-hidden="true">
      <path
        d="M6 3.5 10.5 8 6 12.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
