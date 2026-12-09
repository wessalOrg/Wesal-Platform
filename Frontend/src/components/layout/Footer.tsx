"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import WesalBrandLockup from "@/components/brand/WesalBrandLockup";
import { useAddHallCta } from "@/hooks/useAddHallCta";
import { useT } from "@/i18n";

const QUICK_LINKS = [
  { href: "/", labelKey: "nav.home" },
  { href: "/discover", labelKey: "nav.discover" },
  { href: "/posts-and-offers", labelKey: "nav.postsAndOffers" },
  { href: "/#how-it-works", labelKey: "nav.howItWorks" },
  { href: "/about", labelKey: "nav.about" },
  { href: "/faq", labelKey: "nav.faq" },
] as const;

const ACCOUNT_LINKS = [
  { href: "/register", labelKey: "nav.register" },
  { href: "/login", labelKey: "nav.login" },
] as const;

const SUPPORT_LINKS = [
  { href: "/help", labelKey: "footer.helpCenter" },
  { href: "/about", labelKey: "footer.aboutWesal" },
  { href: "/halls", labelKey: "footer.browseHalls" },
] as const;

const sectionTitleClass =
  "mb-1.5 inline-block w-full border-b-2 border-rose-300/50 pb-0.5 text-[0.88rem] font-bold text-[var(--wesal-maroon)] sm:mb-2 sm:text-sm md:text-base lg:mb-0 lg:border-b-0 lg:pb-0 lg:text-xs lg:font-extrabold";

const linkListClass =
  "flex flex-col items-center gap-1 text-center text-[0.82rem] leading-5 text-[var(--wesal-muted)] sm:gap-1.5 sm:text-sm sm:leading-6 lg:mt-2.5 lg:items-start lg:gap-1.5 lg:text-start lg:text-sm";

export default function Footer() {
  const t = useT();
  const addHall = useAddHallCta();

  return (
    <footer className="wesal-footer relative isolate flex min-h-[100svh] flex-col overflow-hidden border-t border-[var(--wesal-border)] pb-2 lg:min-h-0 lg:pb-0">
      <div className="footer-marble" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/footer/dream-silk.webp?v=1"
          alt=""
          className="footer-marble-img"
          decoding="async"
          loading="lazy"
          fetchPriority="low"
        />
        <div className="footer-marble-wash" />
      </div>

      <div className="container-wesal relative z-10 flex flex-1 flex-col justify-center py-4 sm:py-6 lg:flex-none lg:py-8">
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4 lg:gap-5">
          <div className="col-span-2 flex flex-col items-center text-center md:items-start md:text-start md:-ms-7 lg:col-span-1 lg:-ms-20">
            <WesalBrandLockup logoClassName="h-7 w-auto sm:h-8" nameClassName="text-[0.95rem] sm:text-base" />
            <p className="mt-1.5 max-w-xs text-[0.8rem] leading-5 text-[var(--wesal-muted)] sm:mt-2.5 sm:text-sm sm:leading-7">
              {t("brand.tagline")}
            </p>

            <div className="mt-2.5 flex items-center justify-center gap-1.5 sm:mt-3.5 md:justify-start">
              <SocialLink href="https://www.facebook.com" label={t("footer.facebook")}>
                <FacebookIcon />
              </SocialLink>
              <SocialLink href="https://www.instagram.com/wesal_gaza/" label={t("footer.instagram")}>
                <InstagramIcon />
              </SocialLink>
              <SocialLink href="https://wa.me/970595988398" label={t("footer.whatsapp")}>
                <WhatsAppIcon />
              </SocialLink>
            </div>
          </div>

          <div className="px-1 text-center sm:px-2 lg:px-0 lg:text-start">
            <h3 className={sectionTitleClass}>{t("footer.quickLinks")}</h3>
            <ul className={linkListClass}>
              {QUICK_LINKS.map((item) => (
                <li key={item.href + item.labelKey}>
                  <Link
                    href={item.href}
                    className="block py-px transition-colors hover:text-[var(--wesal-maroon)] sm:py-0.5"
                  >
                    {t(item.labelKey)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-2 px-1 text-center sm:gap-2.5 sm:px-2 lg:gap-4 lg:px-0 lg:text-start">
            <div>
              <h3 className={sectionTitleClass}>{t("footer.account")}</h3>
              <ul className={linkListClass}>
                {ACCOUNT_LINKS.map((item) => (
                  <li key={item.href + item.labelKey}>
                    <Link
                      href={item.href}
                      className="block py-px transition-colors hover:text-[var(--wesal-maroon)] sm:py-0.5"
                    >
                      {t(item.labelKey)}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link
                    href={addHall.href}
                    className="block py-px transition-colors hover:text-[var(--wesal-maroon)] sm:py-0.5"
                    aria-disabled={!addHall.isReady || undefined}
                    data-testid="footer-add-hall-cta"
                    onClick={addHall.guardClick}
                    onMouseEnter={addHall.prefetch}
                    onFocus={addHall.prefetch}
                  >
                    {t("footer.registerHall")}
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className={sectionTitleClass}>{t("footer.help")}</h3>
              <ul className={linkListClass}>
                {SUPPORT_LINKS.map((item) => (
                  <li key={item.href + item.labelKey}>
                    <Link
                      href={item.href}
                      className="block py-px transition-colors hover:text-[var(--wesal-maroon)] sm:py-0.5"
                    >
                      {t(item.labelKey)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div
            id="contact"
            className="col-span-2 mt-0.5 scroll-mt-20 pt-1 text-center lg:col-span-1 lg:mt-0 lg:pt-0 lg:text-start"
          >
            <h3 className={`${sectionTitleClass} mx-auto text-center`}>{t("footer.contact")}</h3>
            <ul className={`${linkListClass} mx-1 gap-1.5 text-center sm:mx-3 sm:gap-2.5 lg:mx-0 lg:gap-2 lg:text-start`}>
              <li>
                <ContactRow icon={<PinIcon />}>
                  <span>{t("footer.location")}</span>
                </ContactRow>
              </li>
              <li>
                <a
                  href="mailto:wesalplatform.gaza@gmail.com"
                  className="transition-colors hover:text-[var(--wesal-maroon)]"
                >
                  <ContactRow icon={<MailIcon />}>
                    <span dir="ltr">wesalplatform.gaza@gmail.com</span>
                  </ContactRow>
                </a>
              </li>
              <li>
                <a
                  href="tel:0595988398"
                  className="transition-colors hover:text-[var(--wesal-maroon)]"
                >
                  <ContactRow icon={<PhoneIcon />}>
                    <span dir="ltr">0595988398</span>
                  </ContactRow>
                </a>
              </li>
              <li>
                <ContactRow icon={<ClockIcon />}>
                  <span>{t("footer.hours")}</span>
                </ContactRow>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="container-wesal relative z-10 mb-0 pb-2 pt-1">
        <div className="mb-2 h-px w-full bg-[#e6d5c8]" />
        <div className="wesal-footer-legal flex flex-nowrap items-center justify-between gap-2 text-[12px] text-[var(--wesal-muted)] sm:gap-3 sm:text-xs">
          <p className="min-w-0 shrink whitespace-nowrap">
            © {new Date().getFullYear()} {t("brand.name")} — {t("footer.rights")}
          </p>
          <div className="flex shrink-0 flex-nowrap items-center gap-2 sm:gap-3">
            <span className="whitespace-nowrap">{t("footer.privacy")}</span>
            <span className="whitespace-nowrap">{t("footer.terms")}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

function ContactRow({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <span className="mx-auto flex w-full items-center justify-center gap-1.5 lg:mx-0 lg:justify-start">
      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-[var(--wesal-maroon)]">
        {icon}
      </span>
      <span className="min-w-0 leading-5">{children}</span>
    </span>
  );
}

function SocialLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--wesal-border)] bg-[var(--wesal-footer)] text-[var(--wesal-maroon)] transition-colors hover:border-[var(--wesal-maroon)] hover:bg-[var(--wesal-maroon)] hover:text-white sm:h-8 sm:w-8"
    >
      {children}
    </a>
  );
}

function FacebookIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H7v3h3v7h3v-7h3l1-3h-4v-2c0-.6.4-1 1-1Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="17.2" cy="6.8" r="1" fill="currentColor" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 3.2A8.7 8.7 0 0 0 4.4 16.3L3.5 20.5l4.3-.9A8.7 8.7 0 1 0 12 3.2Zm4.7 12.3c-.2.5-1 .9-1.6 1-.4.1-.9.1-1.5-.1-1.4-.5-2.8-1.4-3.9-2.6-1-1.1-1.8-2.5-2.1-3.2-.2-.5 0-1 .3-1.3l.7-.8c.2-.2.4-.3.7-.3.1 0 .3 0 .4.2l1 1.7c.1.2.1.4 0 .6l-.3.5c-.1.2-.1.3 0 .5.4.7 1.1 1.5 1.9 2.1.7.6 1.4 1 2.1 1.2.2.1.4 0 .5-.1l.5-.5c.2-.2.4-.2.6-.1l1.7.9c.3.1.4.4.3.7l-.3.9Z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 21s6.5-5.4 6.5-10.2A6.5 6.5 0 1 0 5.5 10.8C5.5 15.6 12 21 12 21Z" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="10.5" r="2.1" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4.5 7.5 12 12.5l7.5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8 4.5h2.2l1 3.2-1.5 1a10.5 10.5 0 0 0 5.6 5.6l1-1.5 3.2 1V17a2 2 0 0 1-2.2 2A13.5 13.5 0 0 1 4.5 7.7 2 2 0 0 1 6.5 5.5H8Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 8v4.5l3 1.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
