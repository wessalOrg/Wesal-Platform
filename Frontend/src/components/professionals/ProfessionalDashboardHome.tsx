"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import AccountActivatedModal from "@/components/professionals/AccountActivatedModal";
import StatsOverviewGrid from "@/components/statistics/StatsOverviewGrid";
import WeeklySummaryBanner from "@/components/statistics/WeeklySummaryBanner";
import { useUiLang } from "@/components/layout/LanguageProvider";
import { useProfessionalAccountAccess } from "@/hooks/useProfessionalAccountAccess";
import { useProfessionalReviewNotes } from "@/hooks/useProfessionalReviewNotes";
import { useProfessionalStatistics } from "@/hooks/useProfessionalStatistics";
import { useProfileAvatarUrl } from "@/hooks/useProfileAvatarUrl";
import { useT } from "@/i18n";
import { useOptionalMessagesInbox } from "@/components/messages/MessagesInboxProvider";
import {
  COORDINATOR_SETUP_PATH,
  DISCOVER_PATH,
  PHOTOGRAPHER_SETUP_PATH,
  professionalAdminMessagesPath,
  professionalProfilePath,
} from "@/lib/account-profile-path";

const DISCOVER_HALLS_PATH = `${DISCOVER_PATH}?filter=Halls`;
import { isPhotographerRole } from "@/lib/account-role";
import { ApiError } from "@/lib/api-error";
import {
  hasSeenAccountActivatedModal,
  markAccountActivatedModalSeen,
  notifyProfessionalAccountApproved,
  subscribePlatformNotifications,
} from "@/lib/platform-notifications-store";
import { professionalRoleLabelKey } from "@/lib/professional-role-label";
import {
  buildAdminAccountSummary,
  contactAdminAccount,
  conversationErrorMessage,
} from "@/services/conversations";
import type { ProfessionalAccountPhase } from "@/types/account-approval";
import type { StatisticsPeriodId } from "@/types/statistics";
import { PROFESSIONAL_POSTS_PATH } from "@/constants/seekerDashboardNav";
import "./professional-dashboard.css";

const RESUBMIT_QUERY = "mode=edit";

type FeatureCard = {
  id: string;
  titleKey: string;
  bodyKey: string;
  ctaKey: string;
  href?: string;
  onClick?: () => void;
  busy?: boolean;
  locked?: boolean;
  icon: ReactNode;
};

export default function ProfessionalDashboardHome() {
  const t = useT();
  const router = useRouter();
  const lang = useUiLang();
  const locale = lang === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  const inbox = useOptionalMessagesInbox();
  const access = useProfessionalAccountAccess();
  const { status: statsStatus, stats, errorKey: statsErrorKey, reload: reloadStats } =
    useProfessionalStatistics(1, 1);
  const [statsPeriod, setStatsPeriod] = useState<StatisticsPeriodId>("30d");
  const [contactPending, setContactPending] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [dismissedActivation, setDismissedActivation] = useState<string | null>(null);
  const activationUserId = access.userId?.trim() || "";
  const activationSeen = useSyncExternalStore(
    subscribePlatformNotifications,
    () => !activationUserId || hasSeenAccountActivatedModal(activationUserId),
    () => true,
  );
  const activatedOpen = !access.statusLoading && access.phase === "approved" &&
    Boolean(activationUserId) && !activationSeen && dismissedActivation !== activationUserId;

  const phase = access.phase;
  const { notes: adminNotes, loading: notesLoading } = useProfessionalReviewNotes(phase);
  const roleLabel = t(professionalRoleLabelKey(access.role));
  const canPublish = access.canPublish;
  const profileId = access.profile?.id?.trim() || access.userId?.trim() || "";
  const publicProfileHref = profileId ? professionalProfilePath(profileId) : "/profile";
  const editHref = isPhotographerRole(access.role)
    ? `${PHOTOGRAPHER_SETUP_PATH}?${RESUBMIT_QUERY}`
    : `${COORDINATOR_SETUP_PATH}?${RESUBMIT_QUERY}`;
  const userName =
    access.profile?.fullName?.trim() || access.displayName?.trim() || "";

  useEffect(() => {
    if (access.statusLoading || phase !== "approved") return;
    const userId = access.userId?.trim();
    if (!userId) return;

    notifyProfessionalAccountApproved(userId);
  }, [access.statusLoading, access.userId, phase]);

  const onCloseActivated = () => {
    const userId = access.userId?.trim();
    if (userId) markAccountActivatedModalSeen(userId);
    setDismissedActivation(userId || null);
  };

  const onContactAdmin = async () => {
    if (contactPending) return;
    setContactPending(true);
    setContactError(null);
    try {
      const thread = await contactAdminAccount();
      // Prefill inbox + selection so /profile/messages opens the Admin thread immediately.
      // Use optional method calls — never block navigation if local inbox wiring throws.
      try {
        inbox?.ensureConversation?.(
          buildAdminAccountSummary(thread.conversationId, thread.createdAt),
        );
        inbox?.selectConversation?.(thread.conversationId);
        inbox?.refreshInbox?.();
      } catch {
        // Ignore — messages page bootstrap opens the Admin thread from the URL.
      }
      router.push(professionalAdminMessagesPath(thread.conversationId));
    } catch (error) {
      setContactError(
        error instanceof ApiError
          ? conversationErrorMessage(error, "start")
          : t("auth.pendingAccount.contactAdminError"),
      );
      // Soft recovery: open Admin messages tab so the page can create/open the thread.
      router.push(professionalAdminMessagesPath());
    } finally {
      setContactPending(false);
    }
  };

  const available: FeatureCard[] = [
    {
      id: "browse",
      titleKey: "pro.dash.feature.browse.title",
      bodyKey: "pro.dash.feature.browse.body",
      ctaKey: "pro.dash.feature.browse.cta",
      href: "/halls",
      icon: <BrowseIcon />,
    },
    {
      id: "book",
      titleKey: "pro.dash.feature.book.title",
      bodyKey: "pro.dash.feature.book.body",
      ctaKey: "pro.dash.feature.book.cta",
      href: DISCOVER_HALLS_PATH,
      icon: <BookIcon />,
    },
    {
      id: "admin",
      titleKey: "pro.dash.feature.admin.title",
      bodyKey: "pro.dash.feature.admin.body",
      ctaKey: contactPending
        ? "auth.pendingAccount.contactAdminOpening"
        : "pro.dash.feature.admin.cta",
      onClick: () => void onContactAdmin(),
      busy: contactPending,
      icon: <ChatIcon />,
    },
  ];

  const locked: FeatureCard[] = [
    {
      id: "content",
      titleKey: "pro.dash.feature.content.title",
      bodyKey: "pro.dash.feature.content.body",
      ctaKey: "pro.dash.feature.lockedCta",
      locked: true,
      icon: <ContentIcon />,
    },
    {
      id: "offer",
      titleKey: "pro.dash.feature.offer.title",
      bodyKey: "pro.dash.feature.offer.body",
      ctaKey: "pro.dash.feature.lockedCta",
      locked: true,
      icon: <OfferIcon />,
    },
    {
      id: "post",
      titleKey: "pro.dash.feature.post.title",
      bodyKey: "pro.dash.feature.post.body",
      ctaKey: "pro.dash.feature.lockedCta",
      locked: true,
      icon: <PostIcon />,
    },
  ];

  const quickActions: FeatureCard[] = [
    {
      id: "qa-book",
      titleKey: "pro.dash.feature.book.title",
      bodyKey: "pro.dash.feature.book.body",
      ctaKey: "pro.dash.feature.book.cta",
      href: DISCOVER_HALLS_PATH,
      icon: <BookIcon />,
    },
    {
      id: "qa-admin",
      titleKey: "pro.dash.feature.admin.title",
      bodyKey: "pro.dash.feature.admin.body",
      ctaKey: contactPending
        ? "auth.pendingAccount.contactAdminOpening"
        : "pro.dash.feature.admin.cta",
      onClick: () => void onContactAdmin(),
      busy: contactPending,
      icon: <ChatIcon />,
    },
    {
      id: "qa-post",
      titleKey: "pro.dash.feature.post.title",
      bodyKey: "pro.dash.quick.post.body",
      ctaKey: "pro.dash.feature.post.cta",
      href: canPublish ? PROFESSIONAL_POSTS_PATH : undefined,
      locked: !canPublish,
      icon: <PostIcon />,
    },
    {
      id: "qa-offer",
      titleKey: "pro.dash.feature.offer.title",
      bodyKey: "pro.dash.quick.offer.body",
      ctaKey: "pro.dash.feature.offer.cta",
      href: canPublish ? publicProfileHref : undefined,
      locked: !canPublish,
      icon: <OfferIcon />,
    },
  ];

  return (
    <div
      className="pro-dash"
      data-testid="professional-dashboard-home"
      data-phase={phase}
      data-role={access.role ?? ""}
    >
      <AccountActivatedModal open={activatedOpen} onClose={onCloseActivated} />

      <StatusBanner
        phase={phase}
        roleLabel={roleLabel}
        userName={userName}
        profileId={profileId}
        canResubmit={access.canResubmitSetup}
        editHref={editHref}
        contactPending={contactPending}
        onContactAdmin={() => void onContactAdmin()}
      />

      {phase === "needs_changes" || phase === "rejected" ? (
        <aside className="pro-dash-notes" data-testid="pro-dash-admin-notes">
          <p className="pro-dash-notes-label">
            {phase === "needs_changes"
              ? t("auth.pendingAccount.notesLabelNeedsChanges")
              : t("auth.pendingAccount.notesLabelRejected")}
          </p>
          {adminNotes ? (
            <p className="pro-dash-notes-body">{adminNotes}</p>
          ) : notesLoading ? (
            <p className="pro-dash-notes-body text-[var(--wesal-muted)]" aria-busy="true">
              {t("common.loading")}
            </p>
          ) : (
            <p className="pro-dash-notes-body text-[var(--wesal-muted)]">
              {t("pro.dash.notesUnavailable")}
            </p>
          )}
        </aside>
      ) : null}

      {contactError ? (
        <p className="text-sm font-medium text-[#b42318]" role="alert">
          {contactError}
        </p>
      ) : null}

      {phase === "approved" ? (
        <section aria-labelledby="pro-dash-quick-heading">
          <h2 id="pro-dash-quick-heading" className="pro-dash-section-title">
            {t("pro.dash.quickTitle")}
          </h2>
          <div className="pro-dash-grid pro-dash-grid--4">
            {quickActions.map((card) => (
              <FeatureCardView key={card.id} card={card} />
            ))}
          </div>
        </section>
      ) : (
        <>
          <section aria-labelledby="pro-dash-available-heading">
            <h2 id="pro-dash-available-heading" className="pro-dash-section-title">
              {t("pro.dash.availableTitle")}
            </h2>
            <div className="pro-dash-grid pro-dash-grid--3">
              {available.map((card) => (
                <FeatureCardView key={card.id} card={card} />
              ))}
            </div>
          </section>

          <section aria-labelledby="pro-dash-locked-heading">
            <h2 id="pro-dash-locked-heading" className="pro-dash-section-title">
              {t("pro.dash.lockedTitle")}
            </h2>
            <div className="pro-dash-grid pro-dash-grid--3">
              {locked.map((card) => (
                <FeatureCardView key={card.id} card={card} />
              ))}
            </div>
          </section>
        </>
      )}

      <section aria-labelledby="pro-dash-stats-heading" data-testid="pro-dash-quick-stats">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 id="pro-dash-stats-heading" className="pro-dash-section-title !mb-0">
              {t("pro.dash.statsTitle")}
            </h2>
            <p className="mt-1 text-sm leading-6 text-[var(--wesal-muted)]">
              {t("pro.dash.statsSubtitle")}
            </p>
          </div>
          <label className="inline-flex min-h-11 w-fit shrink-0 items-center gap-2 rounded-xl border border-[var(--wesal-border)] bg-white px-3 text-sm font-semibold text-[var(--wesal-maroon-dark)] shadow-sm">
            <StatsPeriodCalendarIcon />
            <span className="sr-only">{t("statistics.period.label")}</span>
            <select
              value={statsPeriod}
              onChange={(event) => setStatsPeriod(event.target.value as StatisticsPeriodId)}
              className="bg-transparent py-2 outline-none"
              data-testid="pro-dash-stats-period"
            >
              <option value="30d">{t("statistics.period.30d")}</option>
              <option value="7d">{t("statistics.period.7d")}</option>
              <option value="all">{t("statistics.period.all")}</option>
            </select>
          </label>
        </div>
        {statsStatus === "loading" ? (
          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
            aria-busy="true"
          >
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-[7.5rem] animate-pulse rounded-[1.25rem] bg-[var(--wesal-pink-soft)]"
              />
            ))}
          </div>
        ) : null}
        {statsStatus === "error" ? (
          <div className="rounded-[1.25rem] border border-[#f5c6c2] bg-[#fdecea] p-4" role="alert">
            <p className="text-sm text-[#b42318]">
              {statsErrorKey?.startsWith("statistics.") || statsErrorKey?.startsWith("errors.")
                ? t(statsErrorKey)
                : statsErrorKey || t("statistics.errors.loadFailed")}
            </p>
            <button type="button" className="btn-outline mt-3" onClick={() => void reloadStats()}>
              {t("common.retry")}
            </button>
          </div>
        ) : null}
        {statsStatus === "ready" && stats ? (
          <div className="space-y-4">
            <StatsOverviewGrid stats={stats} locale={locale} />
            <WeeklySummaryBanner stats={stats} locale={locale} />
          </div>
        ) : null}
        {statsStatus === "forbidden" ? (
          <div className="pro-dash-stats">
            <div className="pro-dash-stat">
              <p className="pro-dash-stat-value">—</p>
              <p className="pro-dash-stat-label">{t("statistics.cards.profileViews")}</p>
            </div>
            <div className="pro-dash-stat">
              <p className="pro-dash-stat-value">—</p>
              <p className="pro-dash-stat-label">{t("statistics.cards.postViews")}</p>
            </div>
            <div className="pro-dash-stat">
              <p className="pro-dash-stat-value">—</p>
              <p className="pro-dash-stat-label">{t("statistics.cards.shares")}</p>
            </div>
            <div className="pro-dash-stat">
              <p className="pro-dash-stat-value">—</p>
              <p className="pro-dash-stat-label">{t("statistics.cards.saves")}</p>
            </div>
          </div>
        ) : null}
      </section>

      {phase === "rejected" || phase === "needs_changes" ? (
        <p className="pro-dash-foot">
          <HelpIcon />
          <span>
            {phase === "rejected"
              ? t("pro.dash.whyRejected")
              : t("pro.dash.whyNeedsChanges")}
          </span>
        </p>
      ) : null}
    </div>
  );
}

function StatusBanner({
  phase,
  roleLabel,
  userName,
  profileId,
  canResubmit,
  editHref,
  contactPending,
  onContactAdmin,
}: {
  phase: ProfessionalAccountPhase;
  roleLabel: string;
  userName: string;
  profileId: string;
  canResubmit: boolean;
  editHref: string;
  contactPending: boolean;
  onContactAdmin: () => void;
}) {
  const t = useT();
  const avatarUrl = useProfileAvatarUrl([profileId || null]);
  const greetingName = userName.trim() || t("profile.unspecified");
  const approved = phase === "approved";
  const approvedHello = t("pro.dash.activated.hello", { name: greetingName });

  if (approved) {
    return (
      <section
        className="pro-dash-banner pro-dash-banner--approved pro-dash-banner--greeting"
        data-testid="pro-dash-status-banner"
        aria-label={approvedHello}
      >
        <div className="pro-dash-banner-glow" aria-hidden="true" />
        <div className="pro-dash-banner-main pro-dash-banner-main--greeting">
          <div className="pro-dash-banner-copy">
            <h1 className="pro-dash-banner-title">{approvedHello}</h1>
            <p className="pro-dash-banner-body">{t("pro.dash.activated.sub")}</p>
          </div>
          <span
            className={`pro-dash-banner-avatar${avatarUrl ? " pro-dash-banner-avatar--filled" : ""}`}
            aria-hidden="true"
          >
            <span className="pro-dash-banner-icon-ring" />
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="pro-dash-banner-avatar-img" />
            ) : (
              <span className="pro-dash-banner-avatar-placeholder">
                {initials(greetingName)}
              </span>
            )}
          </span>
        </div>
      </section>
    );
  }

  const copy = bannerCopy(phase, t);
  const statusLabel = bannerStatusLabel(phase, t);

  return (
    <section
      className={`pro-dash-banner pro-dash-banner--${phase}`}
      data-testid="pro-dash-status-banner"
      aria-label={copy.title}
    >
      <div className="pro-dash-banner-glow" aria-hidden="true" />

      <div className="pro-dash-banner-main">
        <span className="pro-dash-banner-icon" aria-hidden="true">
          <span className="pro-dash-banner-icon-ring" />
          <StatusGlyph phase={phase} />
        </span>

        <div className="pro-dash-banner-copy">
          <p className="pro-dash-banner-role">{roleLabel}</p>
          <h1 className="pro-dash-banner-title">{copy.title}</h1>
          <p className="pro-dash-banner-status">{statusLabel}</p>
          <p className="pro-dash-banner-body">{copy.body}</p>
        </div>
      </div>

      <div className="pro-dash-banner-actions">
        {canResubmit ? (
          <Link href={editHref} className="pro-dash-banner-cta" data-testid="pro-dash-edit">
            {t("auth.pendingAccount.editResubmit")}
          </Link>
        ) : null}
        <button
          type="button"
          className={
            canResubmit
              ? "pro-dash-banner-cta pro-dash-banner-cta--ghost"
              : "pro-dash-banner-cta"
          }
          disabled={contactPending}
          aria-busy={contactPending || undefined}
          data-testid="pro-dash-contact-admin"
          onClick={onContactAdmin}
        >
          {contactPending
            ? t("auth.pendingAccount.contactAdminOpening")
            : t("auth.pendingAccount.contactAdmin")}
        </button>
      </div>
    </section>
  );
}

function bannerCopy(
  phase: ProfessionalAccountPhase,
  t: (key: string) => string,
): { title: string; body: string } {
  switch (phase) {
    case "approved":
      return {
        title: t("pro.dash.banner.approved.title"),
        body: t("pro.dash.banner.approved.body"),
      };
    case "rejected":
      return {
        title: t("pro.dash.banner.rejected.title"),
        body: t("pro.dash.banner.rejected.body"),
      };
    case "needs_changes":
      return {
        title: t("pro.dash.banner.needsChanges.title"),
        body: t("pro.dash.banner.needsChanges.body"),
      };
    default:
      return {
        title: t("pro.dash.banner.pending.title"),
        body: t("pro.dash.banner.pending.body"),
      };
  }
}

function bannerStatusLabel(
  phase: ProfessionalAccountPhase,
  t: (key: string) => string,
): string {
  switch (phase) {
    case "approved":
      return t("pro.dash.badge.on");
    case "rejected":
      return t("auth.pendingAccount.statusRejected");
    case "needs_changes":
      return t("auth.pendingAccount.statusNeedsChanges");
    default:
      return t("auth.pendingAccount.statusPending");
  }
}

function FeatureCardView({ card }: { card: FeatureCard }) {
  const t = useT();
  const locked = Boolean(card.locked);
  const ctaLabel = t(card.ctaKey);

  const cta =
    locked || (!card.href && !card.onClick) ? (
      <span className="pro-dash-card-cta" aria-disabled="true">
        {ctaLabel}
      </span>
    ) : card.href ? (
      <Link href={card.href} className="pro-dash-card-cta" prefetch>
        {ctaLabel}
      </Link>
    ) : (
      <button
        type="button"
        className="pro-dash-card-cta"
        disabled={card.busy}
        aria-busy={card.busy || undefined}
        onClick={card.onClick}
      >
        {ctaLabel}
      </button>
    );

  return (
    <article
      className={`pro-dash-card${locked ? " pro-dash-card--locked" : ""}`}
      data-testid={`pro-dash-card-${card.id}`}
    >
      <div className="pro-dash-card-top">
        <span className="pro-dash-card-icon" aria-hidden="true">
          {card.icon}
        </span>
        <span className={`pro-dash-badge ${locked ? "pro-dash-badge--off" : "pro-dash-badge--on"}`}>
          {locked ? t("pro.dash.badge.off") : t("pro.dash.badge.on")}
        </span>
      </div>
      <h3 className="pro-dash-card-title">{t(card.titleKey)}</h3>
      <p className="pro-dash-card-body">{t(card.bodyKey)}</p>
      {cta}
    </article>
  );
}

function StatusGlyph({ phase }: { phase: ProfessionalAccountPhase }) {
  if (phase === "approved") return <CheckGlyph />;
  if (phase === "rejected" || phase === "needs_changes") return <AlertGlyph />;
  return <ClockGlyph />;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (parts.length === 0) return "";
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function ClockGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 8.5v4l2.5 1.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function AlertGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <path
        d="M12 4.5 20 19H4L12 4.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M12 10v4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="17" r="0.9" fill="currentColor" />
    </svg>
  );
}

function CheckGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="m8.5 12.2 2.4 2.4 4.6-4.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatsPeriodCalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 3v4M16 3v4M4 10h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function HelpIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M9.8 9.4a2.3 2.3 0 0 1 4.4.9c0 1.4-1.3 2-2.2 2.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="12" cy="16.4" r="0.9" fill="currentColor" />
    </svg>
  );
}

function BrowseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="m16 16 3.5 3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 3v4M16 3v4M4 10h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
      <path
        d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4 3v-3.2A2.5 2.5 0 0 1 5 13.5v-7Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ContentIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
      <rect x="5" y="4" width="14" height="16" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 9h8M8 13h8M8 17h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function OfferIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
      <path
        d="M4.5 12.5 12 5l7.5 7.5L12 20l-7.5-7.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="9.2" cy="10.2" r="1.1" fill="currentColor" />
    </svg>
  );
}

function PostIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
      <path
        d="M7 17.5 16.5 8l2.5 2.5L9.5 20H7v-2.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="m14.8 9.7 2.5 2.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
