"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import ContentPagination from "@/components/ui/ContentPagination";
import { useContentPagination } from "@/hooks/useContentPagination";
import ProfessionalBioEditor from "@/components/professionals/ProfessionalBioEditor";
import ProfilePhoneCopyButton from "@/components/professionals/ProfilePhoneCopyButton";
import ProfessionalContentCard from "@/components/professionals/ProfessionalContentCard";
import ProfessionalOfferForm from "@/components/professionals/ProfessionalOfferForm";
import ProfessionalPostForm from "@/components/professionals/ProfessionalPostForm";
import PublishingRestrictionBanner from "@/components/moderation/PublishingRestrictionBanner";
import { useOfferLifecycle } from "@/hooks/useOfferLifecycle";
import { useRequestScope } from "@/hooks/useRequestScope";
import { useAccountAccess } from "@/hooks/useAccountAccess";
import { useAccountPublishingLock } from "@/hooks/useAccountPublishingLock";
import { useProfessionalAccountAccess } from "@/hooks/useProfessionalAccountAccess";
import { useProfessionalPublicProfile } from "@/hooks/useProfessionalPublicProfile";
import ConversationInquiryFeedback from "@/components/messages/ConversationInquiryFeedback";
import { useStartProfessionalConversation } from "@/hooks/useStartProfessionalConversation";
import { useT } from "@/i18n";
import { ApiError } from "@/lib/api-error";
import { buildProfessionalContactLoginRedirectPath } from "@/lib/auth-storage";
import { resolveMediaUrl } from "@/lib/hall-media-url";
import {
  PROFESSIONAL_PICTURE_ACCEPT,
  validateProfessionalPicture,
} from "@/lib/professional-picture-validation";
import { isOfferPubliclyVisible } from "@/lib/offer-status";
import {
  isPhotographerProfessional,
  professionalPublicLocation,
} from "@/lib/professional-profile-mapper";
import {
  fetchOwnProfessionalOffers,
  stopProfessionalOffer,
} from "@/services/professional-offers";
import {
  fetchProfessionalProfileOffers,
  fetchProfessionalProfilePosts,
  uploadProfessionalProfilePicture,
} from "@/services/professional-profile";
import type {
  ProfessionalProfileContentItem,
  ProfessionalProfileTab,
  PublicProfessionalProfile,
} from "@/types/professional-profile";
import "./professional-public-profile.css";

type ProfessionalPublicProfileViewProps = {
  userId: string;
  /** Read-only visitor rendering inside the account dashboard. */
  visitorPreview?: boolean;
  showCreateActions?: boolean;
};

function messageLabelKey(profile: PublicProfessionalProfile): string {
  return isPhotographerProfessional(profile.role)
    ? "professionals.contact.photographer"
    : "professionals.contact.coordinator";
}

export default function ProfessionalPublicProfileView(props: ProfessionalPublicProfileViewProps) {
  // Only an actual owner-context change resets drafts and local overrides.
  return <ProfessionalProfileWorkspace key={props.userId} {...props} />;
}

function ProfessionalProfileWorkspace({
  userId,
  visitorPreview = false,
  showCreateActions = true,
}: ProfessionalPublicProfileViewProps) {
  const t = useT();
  const pictureInputId = useId();
  const pictureInputRef = useRef<HTMLInputElement>(null);
  const scope = useRequestScope();
  const { ready, authenticated, userId: viewerId, isAdmin } = useAccountAccess();
  const publishingLock = useAccountPublishingLock();
  const { canPublish, statusLoading: approvalLoading } =
    useProfessionalAccountAccess();
  const { status, profile, errorKey, loading, reload } =
    useProfessionalPublicProfile(userId);
  const { start, starting: contactBusy, error: contactFailure, retry, inquiryKey } = useStartProfessionalConversation();
  const starting = contactBusy && inquiryKey === `profile:${profile?.userId}`;
  const contactError = inquiryKey === `profile:${profile?.userId}` ? contactFailure : null;
  const [tab, setTab] = useState<ProfessionalProfileTab>("posts");
  const [bioOpen, setBioOpen] = useState(false);
  const [localBio, setLocalBio] = useState<string | null | undefined>(undefined);
  const [localPictureUrl, setLocalPictureUrl] = useState<string | null | undefined>(
    undefined,
  );
  const [pictureUploading, setPictureUploading] = useState(false);
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [pictureSuccess, setPictureSuccess] = useState<string | null>(null);
  const [postFormMode, setPostFormMode] = useState<"create" | "edit" | null>(null);
  const [editingPost, setEditingPost] =
    useState<ProfessionalProfileContentItem | null>(null);
  const [postSubmitting, setPostSubmitting] = useState(false);
  const postSaveInProgress = useRef(false);
  const [postActionSuccess, setPostActionSuccess] = useState<string | null>(null);
  const [offerFormOpen, setOfferFormOpen] = useState(false);
  const [offerActionSuccess, setOfferActionSuccess] = useState<string | null>(null);
  const isOwner = Boolean(
    !visitorPreview && ready && authenticated && viewerId && profile && viewerId === profile.userId,
  );
  const canManagePosts = Boolean(
    isOwner && profile?.isPubliclyAvailable && canPublish && !approvalLoading,
  );
  const canManageOffers = canManagePosts;
  const publishingBlocked = !publishingLock.ready || publishingLock.isLocked;
  const availabilityRefreshAttempted = useRef(false);

  useEffect(() => {
    if (publishingBlocked || !canPublish || approvalLoading || profile?.isPubliclyAvailable) {
      availabilityRefreshAttempted.current = false;
      return;
    }
    // A profile fetched during a lock can remain private after the shared lock expires.
    // Retry once per permission transition; an independently private profile must not loop.
    if (!isOwner || profile?.isPubliclyAvailable !== false || availabilityRefreshAttempted.current) return;
    const timer = window.setTimeout(() => {
      availabilityRefreshAttempted.current = true;
      void reload();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [publishingBlocked, canPublish, approvalLoading, profile?.isPubliclyAvailable, isOwner, reload]);

  const displayBio =
    localBio !== undefined ? localBio : (profile?.bio ?? null);
  const displayPictureUrl =
    localPictureUrl !== undefined
      ? localPictureUrl
      : (profile?.profilePictureUrl ?? null);

  const profileIsPublic = profile?.isPubliclyAvailable;
  const profileUserId = profile?.userId;
  const fetchPostsPage = useCallback((page: number, size: number) =>
    fetchProfessionalProfilePosts(userId, page, size), [userId]);
  const fetchOffersPage = useCallback((page: number, size: number) =>
    canManageOffers ? fetchOwnProfessionalOffers(page, size)
      : fetchProfessionalProfileOffers(userId, page, size), [canManageOffers, userId]);
  const postPages = useContentPagination({ context: userId, enabled: Boolean(profileIsPublic && profileUserId),
    pageSize: 12, fetchPage: fetchPostsPage });
  const offerPages = useContentPagination({ context: userId + (canManageOffers ? ":own" : ":public"),
    enabled: Boolean(profileIsPublic && profileUserId), pageSize: 12, fetchPage: fetchOffersPage });
  const posts = postPages.loaded ? postPages.items : null;
  const offers = offerPages.loaded ? offerPages.items : null;
  const pagination = tab === "posts" ? postPages : offerPages;
  const listLoading = pagination.busy;
  const listError = pagination.error ? (tab === "posts"
    ? "professionals.posts.errors.loadFailed" : "professionals.offers.errors.loadFailed") : null;
  const loadTabLists = (nextTab: ProfessionalProfileTab) =>
    nextTab === "posts" ? postPages.refresh() : offerPages.refresh();

  useOfferLifecycle(offers ?? profile?.offers ?? [], {
    enabled: Boolean(profileIsPublic),
    discoverUnloaded: !canManageOffers,
    revalidateAtBoundary: !canManageOffers,
    onRevalidate: () => offerPages.refresh(),
  });

  const onTabChange = (next: ProfessionalProfileTab) => {
    setTab(next);
    if (next !== tab && (next === "posts" || offers !== null || offerPages.error)) {
      void loadTabLists(next);
    }
  };

  const refreshAfterPostMutation = async (mode: "create" | "edit") => {
    const current = scope.capture();
    if (!current()) return;
    await postPages.refresh();
    if (!current()) return;
    setPostActionSuccess(
      mode === "edit"
        ? t("professionals.posts.updateSuccess")
        : t("professionals.posts.createSuccess"),
    );
  };

  const refreshAfterOfferMutation = async (messageKey: string) => {
    const current = scope.capture();
    if (!current()) return;
    await offerPages.refresh();
    if (!current()) return;
    setOfferActionSuccess(t(messageKey));
  };

  const onStopOffer = async (item: ProfessionalProfileContentItem) => {
    const current = scope.capture();
    if (!current() || !canManageOffers) return;
    try {
      await stopProfessionalOffer(item.id);
      if (!current()) return;
      await refreshAfterOfferMutation("professionals.offers.stopSuccess");
    } catch (error) {
      if (!current()) return;
      if (error instanceof ApiError && error.status === 409) {
        await offerPages.refresh();
        if (!current()) return;
        throw new Error(t("professionals.offers.errors.stopConflict"));
      }
      throw error;
    }
  };

  const openPicturePicker = () => {
    setPictureError(null);
    setPictureSuccess(null);
    pictureInputRef.current?.click();
  };

  const onPictureSelected = async (file: File | null) => {
    const current = scope.capture();
    if (!file || !current()) return;
    const issue = validateProfessionalPicture(file);
    if (issue) {
      setPictureError(
        t(
          issue === "tooLarge"
            ? "professionals.picture.errors.tooLarge"
            : issue === "type"
              ? "professionals.picture.errors.type"
              : "professionals.picture.errors.empty",
        ),
      );
      return;
    }
    setPictureUploading(true);
    setPictureError(null);
    setPictureSuccess(null);
    try {
      const url = await uploadProfessionalProfilePicture(file);
      if (!current()) return;
      const bust = `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
      setLocalPictureUrl(bust);
      setPictureSuccess(t("professionals.picture.uploadSuccess"));
      await reload();
    } catch (error) {
      if (!current()) return;
      if (error instanceof ApiError && error.status === 403) {
        setPictureError(t("professionals.picture.errors.forbidden"));
      } else {
        setPictureError(t("professionals.picture.errors.uploadFailed"));
      }
    } finally {
      if (current()) {
        setPictureUploading(false);
        if (pictureInputRef.current) pictureInputRef.current.value = "";
      }
    }
  };

  const loginHref = useMemo(
    () => buildProfessionalContactLoginRedirectPath(userId),
    [userId],
  );

  if (loading) {
    return (
      <div
        className="min-h-[28rem] animate-pulse rounded-3xl bg-white/70"
        aria-busy="true"
        data-testid="professional-profile-loading"
      />
    );
  }

  if (status === "notFound" || (status === "error" && !profile)) {
    return (
      <section
        className="rounded-3xl border border-[color-mix(in_srgb,var(--wesal-maroon)_12%,white)] bg-white px-5 py-10 text-center shadow-sm"
        role="alert"
        data-testid="professional-profile-unavailable"
      >
        <h1 className="text-xl font-bold text-[var(--wesal-text)]">
          {t(
            status === "notFound"
              ? "professionals.profile.unavailableTitle"
              : "professionals.profile.errors.loadFailed",
          )}
        </h1>
        <p className="mt-2 text-sm leading-7 text-[var(--wesal-muted)]">
          {t(
            status === "notFound"
              ? "professionals.profile.unavailableBody"
              : errorKey || "professionals.profile.errors.loadFailed",
          )}
        </p>
        {status === "error" ? (
          <button type="button" className="btn-outline mt-5" onClick={() => void reload()}>
            {t("common.retry")}
          </button>
        ) : (
          <Link href="/" className="btn-outline mt-5 inline-flex">
            {t("professionals.profile.backHome")}
          </Link>
        )}
      </section>
    );
  }

  if (!profile) return null;

  if (!profile.isPubliclyAvailable) {
    return (
      <section
        className="rounded-3xl border border-[color-mix(in_srgb,var(--wesal-maroon)_12%,white)] bg-white px-5 py-10 text-center shadow-sm"
        data-testid="professional-profile-private"
      >
        <h1 className="text-xl font-bold text-[var(--wesal-text)]">
          {t("professionals.profile.notPublicTitle")}
        </h1>
        <p className="mt-2 text-sm leading-7 text-[var(--wesal-muted)]">
          {t("professionals.profile.notPublicBody")}
        </p>
        <Link href="/profile" className="btn-outline mt-5 inline-flex">
          {t("professionals.profile.backAccount")}
        </Link>
      </section>
    );
  }

  const avatarUrl = displayPictureUrl ? resolveMediaUrl(displayPictureUrl) : "";
  const location = professionalPublicLocation(profile);
  const postsForTab = posts ?? [];
  // Public visitors only see active offers; owners keep full mine list for stop/manage.
  const offersForTab = (offers ?? []).filter((offer) =>
    canManageOffers
      ? true
      : isOfferPubliclyVisible(offer.startsAt, offer.endsAt, offer.stoppedAt),
  );
  const postsCount = postPages.total ?? "\u2026";
  // A boundary can invalidate a public total before the replacement response arrives.
  const offersCount = !canManageOffers && offers?.some((offer) =>
    !isOfferPubliclyVisible(offer.startsAt, offer.endsAt, offer.stoppedAt))
    ? "\u2026" : (offerPages.total ?? "\u2026");

  return (
    <div className={`ppp${!isOwner ? " ppp--visitor" : ""}`} data-testid="professional-public-profile">
      <section className="ppp-hero">
        <div className="ppp-hero-inner">
          <div className="ppp-identity">
            <div className="ppp-avatar-wrap">
              <div className="ppp-avatar">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt={t("professionals.profile.avatarAlt", {
                      name: profile.displayName,
                    })}
                  />
                ) : (
                  <div className="ppp-avatar-fallback" aria-hidden="true">
                    {profile.displayName.slice(0, 1)}
                  </div>
                )}
              </div>
              {isOwner ? (
                <button
                  type="button"
                  className="ppp-avatar-edit"
                  disabled={pictureUploading}
                  aria-busy={pictureUploading || undefined}
                  aria-label={t("professionals.picture.changeAction")}
                  data-testid="professional-picture-edit-avatar"
                  onClick={openPicturePicker}
                >
                  <PencilIcon />
                </button>
              ) : null}
            </div>

            <div className="ppp-identity-text">
              <div className="ppp-name-row">
                <h1 className="ppp-name">{profile.displayName}</h1>
                <span className="ppp-verified">
                  <CheckIcon />
                  {t("professionals.profile.verified")}
                </span>
              </div>
              {displayBio ? (
                <p className="ppp-bio-inline">{displayBio}</p>
              ) : (
                <p className="ppp-bio-inline ppp-bio-empty">
                  {t("professionals.bio.empty")}
                </p>
              )}
              {location || profile.phoneNumber?.trim() ? (
                <div className="ppp-contact-details">
                  {profile.phoneNumber?.trim() ? (
                    <div className="ppp-phone-group">
                    <a className="ppp-phone" href={`tel:${profile.phoneNumber.replace(/[^\d+]/g, "")}`}
                      data-testid="professional-profile-phone">
                      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="m7 3 3 5-2.5 2.5a15 15 0 0 0 6 6L16 14l5 3-1 4C10 22 2 14 3 4l4-1Z"
                          stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span dir="ltr">{profile.phoneNumber}</span>
                    </a>
                    <ProfilePhoneCopyButton key={profile.phoneNumber} phone={profile.phoneNumber} />
                    </div>
                  ) : null}
                  {location ? (
                    <p className="ppp-location ppp-location-contact" data-testid="professional-profile-location">
                      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                        <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.7" />
                      </svg>
                      <span>{location}</span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="ppp-side">
            <div className="ppp-stats" aria-label={t("professionals.profile.statsAria")}>
              <div className="ppp-stat">
                <span className="ppp-stat-value">{postsCount}</span>
                <span className="ppp-stat-label">
                  {t("professionals.profile.statPosts")}
                </span>
              </div>
              <div className="ppp-stat">
                <span className="ppp-stat-value">{offersCount}</span>
                <span className="ppp-stat-label">
                  {t("professionals.profile.statOffers")}
                </span>
              </div>
            </div>

            {isOwner ? (
              <div className="ppp-owner-actions">
                <input
                  ref={pictureInputRef}
                  id={pictureInputId}
                  type="file"
                  accept={PROFESSIONAL_PICTURE_ACCEPT}
                  className="ppp-file-input"
                  data-testid="professional-picture-input"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    void onPictureSelected(file);
                  }}
                />
                <button
                  type="button"
                  className="ppp-owner-card"
                  disabled={pictureUploading}
                  aria-busy={pictureUploading || undefined}
                  data-testid="professional-picture-change"
                  onClick={openPicturePicker}
                >
                  <span className="ppp-owner-card-icon" aria-hidden="true">
                    <CameraIcon />
                  </span>
                  <span className="ppp-owner-card-copy">
                    <span className="ppp-owner-card-title">
                      {pictureUploading
                        ? t("professionals.picture.uploading")
                        : t("professionals.picture.changeAction")}
                    </span>
                    <span className="ppp-owner-card-hint">
                      {t("professionals.picture.changeHint")}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="ppp-owner-card"
                  data-testid="professional-bio-edit-open"
                  onClick={() => {
                    setBioOpen(true);
                    setPictureSuccess(null);
                  }}
                >
                  <span className="ppp-owner-card-icon" aria-hidden="true">
                    <PencilIcon />
                  </span>
                  <span className="ppp-owner-card-copy">
                    <span className="ppp-owner-card-title">
                      {t("professionals.bio.editAction")}
                    </span>
                    <span className="ppp-owner-card-hint">
                      {t("professionals.bio.editHint")}
                    </span>
                  </span>
                </button>
                {pictureError ? (
                  <p className="ppp-picture-error" role="alert">
                    {pictureError}
                  </p>
                ) : null}
                {pictureSuccess ? (
                  <p className="ppp-picture-success" role="status">
                    {pictureSuccess}
                  </p>
                ) : null}
              </div>
            ) : !isAdmin ? (
              <div className="ppp-owner-actions">
                {ready && !authenticated ? (
                  <Link
                    href={loginHref}
                    className="btn-primary ppp-message inline-flex items-center justify-center"
                    data-testid="professional-contact-login"
                  >
                    <MessageIcon />
                    <span>{t(messageLabelKey(profile))}</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="btn-primary ppp-message"
                    disabled={visitorPreview || starting || !ready}
                    aria-busy={starting || undefined}
                    data-testid="professional-contact"
                    onClick={() => void start(profile.userId, { loginHref })}
                  >
                    <MessageIcon />
                    <span>{starting
                      ? t("professionals.contact.opening")
                      : t(messageLabelKey(profile))}</span>
                  </button>
                )}
                <ConversationInquiryFeedback error={contactError} onRetry={() => { void retry(); }} />
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {bioOpen && isOwner ? (
        <ProfessionalBioEditor
          initialBio={displayBio}
          initialPhoneNumber={profile.editablePhoneNumber ?? profile.phoneNumber}
          initialLocation={profile.shopLocation ?? profile.studioLocation}
          onClose={() => setBioOpen(false)}
          onSaved={(next) => {
            if (!scope.isActive()) return;
            setLocalBio(next);
            void reload();
          }}
        />
      ) : null}

      <div className="ppp-toolbar">
        <div
          className="ppp-tabs"
          role="tablist"
          aria-label={t("professionals.tabs.aria")}
        >
          {(
            [
              ["posts", "professionals.tabs.posts"],
              ["offers", "professionals.tabs.offers"],
            ] as const
          ).map(([id, labelKey]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="ppp-tab"
              data-testid={`professional-tab-${id}`}
              onClick={() => onTabChange(id)}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>

        {showCreateActions && (canManagePosts || canManageOffers) ? (
          <div className="ppp-manage">
            {canManagePosts ? (
              <button
                type="button"
                className="btn-primary !min-h-10 px-3.5 text-sm disabled:cursor-not-allowed disabled:opacity-55"
                data-testid="professional-post-create-open"
                disabled={publishingBlocked || postSubmitting}
                title={
                  publishingLock.isLocked
                    ? t("moderation.restriction.blocked")
                    : undefined
                }
                onClick={() => {
                  if (publishingBlocked || postSaveInProgress.current) return;
                  setEditingPost(null);
                  setPostFormMode("create");
                  setOfferFormOpen(false);
                  setPostActionSuccess(null);
                  setBioOpen(false);
                }}
              >
                {t("professionals.posts.createAction")}
              </button>
            ) : null}
            {canManageOffers ? (
              <button
                type="button"
                className="btn-outline !min-h-10 px-3.5 text-sm disabled:cursor-not-allowed disabled:opacity-55"
                data-testid="professional-offer-create-open"
                disabled={publishingBlocked || postSubmitting}
                title={
                  publishingLock.isLocked
                    ? t("moderation.restriction.blocked")
                    : undefined
                }
                onClick={() => {
                  if (publishingBlocked || postSaveInProgress.current) return;
                  setOfferFormOpen(true);
                  setPostFormMode(null);
                  setEditingPost(null);
                  setOfferActionSuccess(null);
                  setBioOpen(false);
                }}
              >
                {t("professionals.offers.createAction")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {isOwner && publishingLock.isLocked ? (
        <PublishingRestrictionBanner lockedUntil={publishingLock.lockedUntil} />
      ) : null}

      {postActionSuccess || offerActionSuccess ? (
        <p className="text-sm font-medium text-[var(--wesal-maroon)]" role="status">
          {offerActionSuccess ?? postActionSuccess}
        </p>
      ) : null}

      {postFormMode && canManagePosts && !publishingBlocked ? (
        <ProfessionalPostForm
          mode={postFormMode}
          initialPost={postFormMode === "edit" ? editingPost : null}
          onSubmittingChange={(submitting) => {
            if (!scope.isActive()) return;
            postSaveInProgress.current = submitting;
            setPostSubmitting(submitting);
          }}
          onClose={() => {
            if (postSaveInProgress.current) return;
            setPostFormMode(null);
            setEditingPost(null);
          }}
          onSaved={() => {
            void refreshAfterPostMutation(postFormMode);
          }}
        />
      ) : null}

      {offerFormOpen && canManageOffers && !publishingBlocked ? (
        <ProfessionalOfferForm
          onClose={() => setOfferFormOpen(false)}
          onSaved={() => {
            void refreshAfterOfferMutation("professionals.offers.createSuccess");
          }}
        />
      ) : null}

      {tab === "posts" ? (
        listLoading && posts === null ? (
          <ListLoading />
        ) : listError && tab === "posts" && posts === null ? (
          <ListError message={t(listError)} onRetry={() => void loadTabLists("posts")} />
        ) : (
          <ContentSection
            title={t("professionals.posts.title")}
            empty={t("professionals.posts.empty")}
            items={postsForTab}
            kind="post"
            canEdit={canManagePosts}
            editDisabled={postSubmitting || publishingBlocked}
            onEdit={(item) => {
              if (publishingBlocked || !canManagePosts || postSaveInProgress.current) return;
              setEditingPost(item);
              setPostFormMode("edit");
              setPostActionSuccess(null);
              setBioOpen(false);
            }}
          />
        )
      ) : null}

      {tab === "offers" ? (
        listLoading && offers === null ? (
          <ListLoading />
        ) : listError && offers === null ? (
          <ListError message={t(listError)} onRetry={() => void loadTabLists("offers")} />
        ) : (
          <ContentSection
            title={t("professionals.offers.title")}
            empty={
              canManageOffers
                ? t("professionals.offers.emptyOwner")
                : t("professionals.offers.empty")
            }
            items={offersForTab}
            kind="offer"
            canStop={canManageOffers && !publishingBlocked}
            onStop={onStopOffer}
            showLifecycle={canManageOffers}
          />
        )
      ) : null}
      {profileIsPublic && (pagination.loaded || !pagination.error) ? <ContentPagination {...pagination}
        onMore={() => void pagination.loadMore()} onRetry={() => void pagination.refresh()} /> : null}
    </div>
  );
}

function ContentSection({
  title,
  empty,
  items,
  kind,
  canEdit = false,
  editDisabled = false,
  onEdit,
  canStop = false,
  onStop,
  showLifecycle = false,
}: {
  title: string;
  empty: string;
  items: ProfessionalProfileContentItem[];
  kind: "post" | "offer";
  canEdit?: boolean;
  editDisabled?: boolean;
  onEdit?: (item: ProfessionalProfileContentItem) => void;
  canStop?: boolean;
  onStop?: (item: ProfessionalProfileContentItem) => Promise<void> | void;
  showLifecycle?: boolean;
}) {
  return (
    <section className="ppp-section">
      <h2 className="ppp-section-title">{title}</h2>
      {items.length === 0 ? (
        <p className="ppp-section-empty">{empty}</p>
      ) : (
        <div className="ppp-grid">
          {items.map((item) => (
            <ProfessionalContentCard
              key={item.id}
              item={item}
              kind={kind}
              canEdit={canEdit}
              editDisabled={editDisabled}
              onEdit={onEdit}
              canStop={canStop}
              onStop={onStop}
              showLifecycle={showLifecycle}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ListLoading() {
  return (
    <div
      className="h-40 animate-pulse rounded-3xl bg-white/80"
      aria-busy="true"
      data-testid="professional-content-loading"
    />
  );
}

function ListError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const t = useT();
  return (
    <section className="rounded-3xl bg-white p-5 text-center" role="alert">
      <p className="text-sm text-[var(--wesal-muted)]">{message}</p>
      <button type="button" className="btn-outline mt-4" onClick={onRetry}>
        {t("common.retry")}
      </button>
    </section>
  );
}

function MessageIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5H5l-4 2 1.8-6A8.5 8.5 0 1 1 20.5 11.5Z"
        stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.78-9.72a.75.75 0 00-1.06-1.06L9 10.94 7.28 9.22a.75.75 0 10-1.06 1.06l2.25 2.25a.75.75 0 001.06 0l4.25-4.25z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.862 3.487a2.1 2.1 0 113.0 2.95L7.5 18.8 3 20l1.2-4.5L16.862 3.487z"
      />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 8.5A2.5 2.5 0 016.5 6h1.2l1.1-1.6A1.5 1.5 0 0110.05 3.5h3.9a1.5 1.5 0 011.25.9L16.3 6h1.2A2.5 2.5 0 0120 8.5v9A2.5 2.5 0 0117.5 20h-11A2.5 2.5 0 014 17.5v-9z"
      />
      <circle cx="12" cy="13" r="3.25" />
    </svg>
  );
}
