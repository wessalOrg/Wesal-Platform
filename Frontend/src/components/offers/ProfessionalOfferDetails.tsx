"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import ContentImageGallery from "@/components/posts/ContentImageGallery";
import PostInquiryButton from "@/components/posts/PostInquiryButton";
import OfferDateRange from "./OfferDateRange";
import OfferPriceDisplay from "./OfferPriceDisplay";
import PostEditorIcon from "@/components/professionals/PostEditorIcon";
import { useT } from "@/i18n";
import { ApiError } from "@/lib/api-error";
import { readAuthenticatedAccount, serverAuthenticatedAccount, subscribeAuthenticatedAccount } from "@/lib/authenticated-account";
import { notifyConversationViewingChanged } from "@/lib/conversation-viewing";
import { readConversationContext } from "@/lib/conversation-context";
import { readConversationInquiry } from "@/lib/conversation-inquiry";
import { isOfferPubliclyVisible } from "@/lib/offer-status";
import { useOfferLifecycle } from "@/hooks/useOfferLifecycle";
import { useRequestScope } from "@/hooks/useRequestScope";
import { professionalProfilePath } from "@/lib/account-profile-path";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/body-scroll-lock";
import { containDialogTab, isUsableDialogFocusTarget } from "@/lib/dialog-focus";
import { fetchProfessionalOffer } from "@/services/professional-offers";
import type { ProfessionalOffer } from "@/types/offers";
import "./professional-offer-details.css";

type OfferDetailsState =
  | { status: "loading" }
  | { status: "error"; errorKey: string }
  | { status: "ready"; offer: ProfessionalOffer };

export default function ProfessionalOfferDetails({ offerId, disabled = false, managementPreview = false }: { offerId: string; disabled?: boolean; managementPreview?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" className="btn-outline !min-h-9 mt-1 w-full px-3 text-sm" disabled={disabled}
      data-testid={`professional-offer-open-${offerId}`} onClick={() => setOpen(true)}>{t("offers.card.viewDetails")}</button>
    {open ? <OfferDetailsDialog key={offerId} offerId={offerId} managementPreview={managementPreview} onClose={close} /> : null}
  </>;
}

export function OfferDetailsDialog({ offerId, onClose, managementPreview = false }: {
  offerId: string;
  onClose: () => void;
  managementPreview?: boolean;
}) {
  const t = useT();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const restoreTriggerFocus = useRef(true);
  const account = useSyncExternalStore(subscribeAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount);
  const scope = useRequestScope();
  const [attempt, setAttempt] = useState(0);
  const context = useMemo(() => ({ account, offerId, attempt }), [account, offerId, attempt]);
  const [loaded, setLoaded] = useState<{ context: typeof context; value: OfferDetailsState } | null>(null);
  const state: OfferDetailsState = loaded?.context === context ? loaded.value : { status: "loading" };
  useOfferLifecycle(state.status === "ready" ? [state.offer] : [], { enabled: !managementPreview, revalidateAtBoundary: false });
  const unavailable = state.status === "ready" && !managementPreview &&
    !isOfferPubliclyVisible(state.offer.startsAt, state.offer.endsAt, state.offer.stoppedAt);
  const closeDialog = () => {
    dialogRef.current?.close();
    notifyConversationViewingChanged();
    onClose();
  };
  const handOffConversation = () => {
    restoreTriggerFocus.current = false;
    closeDialog();
    // React must first apply the selected conversation and remove this modal.
    requestAnimationFrame(() => {
      if (readAuthenticatedAccount() !== account || document.querySelector("dialog:modal")) return;
      const context = readConversationContext();
      if (readConversationInquiry().pending || context?.account !== account || context.target.kind !== "offer" || context.target.id !== offerId) return;
      const panel = document.querySelector<HTMLElement>('[data-testid="messages-inbox-overlay"]');
      const target = panel?.querySelector<HTMLElement>('textarea:not(:disabled)') ?? panel?.querySelector<HTMLElement>('[data-testid="messages-inbox-close"]');
      if (target && isUsableDialogFocusTarget(target)) target.focus({ preventScroll: true });
    });
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    notifyConversationViewingChanged();
    lockBodyScroll();
    return () => { dialog?.close(); notifyConversationViewingChanged(); unlockBodyScroll(); if (restoreTriggerFocus.current && previousFocus && isUsableDialogFocusTarget(previousFocus)) previousFocus.focus({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    const lease = scope.latest("offer-details");
    const controller = new AbortController();
    const current = () => lease() && !controller.signal.aborted && readAuthenticatedAccount() === account;
    const unsubscribe = subscribeAuthenticatedAccount(() => { if (readAuthenticatedAccount() !== account) controller.abort(); });
    void Promise.resolve().then(() => {
      if (!current()) return null;
      if (!offerId.trim()) throw new ApiError("offers.errors.notFound", 404);
      return fetchProfessionalOffer(offerId, controller.signal);
    }).then((offer) => {
      if (!current() || !offer) return;
      if (offer.id !== offerId) throw new ApiError("offers.errors.notFound", 404);
      setLoaded({ context, value: { status: "ready", offer } });
    }).catch((error: unknown) => {
      if (!current()) return;
      const errorKey = error instanceof ApiError && error.status === 404 ? "offers.errors.notFound"
        : error instanceof ApiError && (error.status === 401 || error.status === 403) ? "offers.errors.unavailable" : "offers.errors.loadFailed";
      setLoaded({ context, value: { status: "error", errorKey } });
    });
    return () => { controller.abort(); unsubscribe(); scope.latest("offer-details"); };
  }, [account, context, offerId, scope]);

  return <dialog ref={dialogRef} className="professional-offer-details" aria-labelledby={titleId}
    data-testid="professional-offer-details"
    onKeyDown={event => {
      if (event.key === "Escape") event.stopPropagation();
      if (event.target instanceof Element && event.target.closest("dialog") === event.currentTarget) containDialogTab(event, event.currentTarget);
    }}
    onCancel={(event) => { event.preventDefault(); closeDialog(); }}>
    <header className="professional-offer-details-heading">
      <h2 id={titleId}>{t("offers.form.details")}</h2>
      <button type="button" onClick={closeDialog} aria-label={t("common.close")}><PostEditorIcon name="close" /></button>
    </header>
    {state.status === "loading" ? <p className="p-6 text-sm text-[var(--wesal-muted)]" role="status">{t("common.loading")}</p> : null}
    {state.status === "error" ? <div className="p-6">
      <p className="text-sm text-[#b42318]" role="alert">{t(state.errorKey)}</p>
      <button type="button" className="btn-outline mt-4 px-4" onClick={() => {
        setAttempt((current) => current + 1);
      }}>{t("common.retry")}</button>
    </div> : null}
    {unavailable ? <p className="p-6 text-sm text-[var(--wesal-muted)]" role="alert">{t("offers.errors.unavailable")}</p> : null}
    {state.status === "ready" && !unavailable ? <div className="professional-offer-details-layout">
      <ContentImageGallery key={state.offer.id} images={state.offer.images} emptyState={t("offers.card.noImage")} />
      <div className="professional-offer-details-content">
        <p className="whitespace-pre-wrap break-words text-sm leading-7 text-[var(--wesal-text)]" data-testid="professional-offer-full-text">
          {state.offer.content?.trim() || t("offers.card.untitled")}
        </p>
        <OfferPriceDisplay oldPrice={state.offer.oldPrice} offerPrice={state.offer.offerPrice} />
        <OfferDateRange startsAt={state.offer.startsAt} endsAt={state.offer.endsAt} />
        {!managementPreview && state.offer.ownerUserId ? <Link href={professionalProfilePath(state.offer.ownerUserId)} className="text-sm font-bold text-[var(--wesal-maroon)]" onClick={closeDialog}>{t("offers.card.viewProfile")}</Link> : null}
        {!managementPreview ? <PostInquiryButton kind="offer" contentId={state.offer.id} variant="outline" onNavigated={handOffConversation} /> : null}
      </div>
    </div> : null}
  </dialog>;
}
