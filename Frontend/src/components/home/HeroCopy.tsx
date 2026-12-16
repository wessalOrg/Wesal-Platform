"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import LangDir from "@/components/layout/LangDir";
import { useUiLang } from "@/components/layout/LanguageProvider";
import { useT } from "@/i18n";
import { requestOpenAssistant } from "@/lib/assistant-events";
import type { HomepageIntro } from "@/types/homepage";

type HeroCopyProps = {
  titleId?: string;
  /**
   * Desktop and mobile each mount a copy of the hero text.
   * Only the viewport-active variant may expose the document H1.
   */
  layout: "desktop" | "mobile";
  intro: HomepageIntro;
};

function useIsMdUp() {
  const [isMdUp, setIsMdUp] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsMdUp(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return isMdUp;
}

function CompassIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="m15.6 8.4-2 5.2-5.2 2 2-5.2 5.2-2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Smooth-scroll to the Event Request block without sticking a hash on the URL. */
function scrollToEventRequestSection() {
  const tryScroll = (attempts = 0) => {
    const el = document.getElementById("event-request");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (attempts < 30) {
      window.setTimeout(() => tryScroll(attempts + 1), 50);
    }
  };
  tryScroll();
}

/** Hero copy: brand, heading, short description and the two calls to action. */
export default function HeroCopy({ titleId, layout, intro }: HeroCopyProps) {
  const t = useT();
  const lang = useUiLang();
  const isMdUp = useIsMdUp();
  const asHeading = layout === "desktop" ? isMdUp : !isMdUp;
  const arrow = lang === "ar" ? "←" : "→";
  const titleClassName =
    "hero-copy-title text-[1.2rem] font-extrabold leading-[1.7] text-[var(--wesal-gold)] sm:text-[1.4rem] md:-mx-8 md:text-[0.95rem] lg:text-[1.1rem] xl:text-[1.35rem]";

  return (
    <LangDir className="hero-copy-enter mx-auto w-full max-w-[24.5rem] text-center">
      <p className="sr-only">{intro.platformName}</p>

      {asHeading ? (
        <h1 id={titleId} className={titleClassName}>
          <span className="hero-copy-line block md:whitespace-nowrap">{t("home.hero.heading")}</span>
        </h1>
      ) : (
        <p className={titleClassName} aria-hidden="true">
          <span className="hero-copy-line block md:whitespace-nowrap">{t("home.hero.heading")}</span>
        </p>
      )}

      <div className="hero-copy-tagline mt-5 flex items-center gap-3">
        <span className="hero-copy-rule h-px flex-1 bg-[var(--wesal-maroon)]/70" />
        <p
          className="hero-copy-eyebrow shrink-0 text-[1.55rem] font-extrabold leading-none text-[var(--wesal-maroon)] sm:text-[2.4rem]"
          aria-hidden="true"
        >
          {t("brand.name")}
        </p>
        <span className="hero-copy-rule h-px flex-1 bg-[var(--wesal-maroon)]/70" />
      </div>

      <p className="hero-copy-desc mt-3.5 text-sm leading-7 text-[var(--wesal-text)] sm:mt-5 sm:text-[0.95rem] sm:leading-8">
        {t("home.hero.description")}
      </p>

      <div className="hero-copy-desc hero-copy-actions mt-5 flex w-full flex-col items-center gap-3 sm:mt-6">
        <div className="flex w-full flex-nowrap items-center justify-center gap-2">
          <button
            type="button"
            className="btn-primary min-h-11 shrink-0 px-3 text-[0.72rem] font-semibold whitespace-nowrap sm:px-5 sm:text-sm"
            onClick={requestOpenAssistant}
            data-testid="hero-cta-start"
          >
            {t("home.hero.ctaStart")}
            <span aria-hidden="true" className="ms-1.5 sm:ms-2">
              {arrow}
            </span>
          </button>
          <Link
            href="/discover"
            className="btn-outline min-h-11 shrink-0 gap-1.5 px-3 text-[0.72rem] font-semibold whitespace-nowrap sm:gap-2 sm:px-5 sm:text-sm"
            data-testid="hero-cta-explore"
          >
            <CompassIcon />
            {t("home.hero.ctaExplore")}
          </Link>
        </div>
        <button
          type="button"
          className="hero-cta-event-request relative inline-flex min-h-10 items-center gap-1.5 overflow-hidden rounded-full border border-[var(--wesal-maroon)]/25 bg-[color-mix(in_srgb,var(--wesal-maroon)_8%,white)] px-4 text-[0.78rem] font-extrabold text-[var(--wesal-maroon)] transition-colors hover:border-[var(--wesal-maroon)]/45 hover:bg-[color-mix(in_srgb,var(--wesal-maroon)_14%,white)] sm:text-sm"
          data-testid="hero-cta-event-request"
          onClick={() => scrollToEventRequestSection()}
        >
          <span className="relative z-[1]">{t("home.hero.ctaEventRequest")}</span>
          <span aria-hidden="true" className="relative z-[1]">
            {arrow}
          </span>
        </button>
      </div>
    </LangDir>
  );
}
