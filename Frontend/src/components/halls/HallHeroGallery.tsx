"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import HallImage, { HALL_IMAGE_PLACEHOLDER } from "@/components/halls/HallImage";
import { useT } from "@/i18n";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/body-scroll-lock";
import { containDialogTab, isUsableDialogFocusTarget } from "@/lib/dialog-focus";

type HallHeroGalleryProps = {
  images: string[];
  hallName: string;
};

export default function HallHeroGallery({
  images,
  hallName,
}: HallHeroGalleryProps) {
  const t = useT();
  const isEmptyGallery = images.length === 0;
  const gallery = isEmptyGallery ? [HALL_IMAGE_PLACEHOLDER] : images;
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const lightboxTitleId = useId();
  const [prevImages, setPrevImages] = useState(images);
  if (prevImages !== images) {
    setPrevImages(images);
    setActiveIndex(0);
  }

  const openLightbox = (index: number) => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setLightboxIndex(index);
  };
  const closeLightbox = useCallback(() => setLightboxIndex(null), []);

  const showPrev = useCallback(() => {
    setActiveIndex((current) => (current - 1 + gallery.length) % gallery.length);
  }, [gallery.length]);

  const showNext = useCallback(() => {
    setActiveIndex((current) => (current + 1) % gallery.length);
  }, [gallery.length]);

  const lightboxPrev = useCallback(() => {
    setLightboxIndex((current) =>
      current == null ? null : (current - 1 + gallery.length) % gallery.length,
    );
  }, [gallery.length]);

  const lightboxNext = useCallback(() => {
    setLightboxIndex((current) =>
      current == null ? null : (current + 1) % gallery.length,
    );
  }, [gallery.length]);

  useEffect(() => {
    if (lightboxIndex == null) return;
    const opener = openerRef.current;
    lockBodyScroll();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
      }
      if (event.key === "ArrowLeft") lightboxNext();
      if (event.key === "ArrowRight") lightboxPrev();
    };
    document.addEventListener("keydown", onKey);
    queueMicrotask(() => closeButtonRef.current?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener("keydown", onKey);
      unlockBodyScroll();
      if (opener && isUsableDialogFocusTarget(opener)) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [lightboxIndex, lightboxNext, lightboxPrev, closeLightbox]);

  return (
    <>
      <section
        id="hall-photos"
        className="hall-hero-gallery relative min-w-0 scroll-mt-28 overflow-hidden rounded-2xl border-0 bg-[var(--wesal-pink)]"
        aria-label={t("halls.gallery.openFull", { name: hallName })}
        data-testid="hall-hero-gallery"
      >
        {isEmptyGallery ? (
          <p
            className="absolute start-3 top-3 z-20 rounded-lg bg-white/90 px-3 py-1.5 text-xs text-[var(--wesal-muted)]"
            role="status"
          >
            {t("halls.gallery.empty")}
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => openLightbox(activeIndex)}
          className="group relative block w-full cursor-zoom-in"
          aria-label={t("halls.gallery.openFull", { name: hallName })}
        >
          <div className="relative aspect-[16/10] w-full sm:aspect-[2/1] lg:aspect-[21/9]">
            <HallImage
              src={gallery[activeIndex] ?? HALL_IMAGE_PLACEHOLDER}
              alt={hallName}
              fill
              priority
              className="object-cover"
              sizes="100vw"
            />
          </div>
        </button>

        {gallery.length > 1 ? (
          <>
            <button
              type="button"
              onClick={showPrev}
              className="absolute end-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[var(--wesal-maroon)] shadow sm:inline-flex"
              aria-label={t("halls.catalog.prevPage")}
            >
              ›
            </button>
            <button
              type="button"
              onClick={showNext}
              className="absolute start-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[var(--wesal-maroon)] shadow sm:inline-flex"
              aria-label={t("halls.catalog.nextPage")}
            >
              ‹
            </button>
            <div
              className="absolute inset-x-0 bottom-3 z-20 flex justify-center gap-1.5"
              role="tablist"
              aria-label={hallName}
            >
              {gallery.map((image, index) => (
                <button
                  key={`${image}-${index}`}
                  type="button"
                  role="tab"
                  aria-selected={index === activeIndex}
                  aria-label={`${index + 1} / ${gallery.length}`}
                  className={`h-2.5 rounded-full transition ${
                    index === activeIndex
                      ? "w-2.5 bg-[var(--wesal-maroon)]"
                      : "w-2.5 bg-white/55 hover:bg-white/80"
                  }`}
                  onClick={() => setActiveIndex(index)}
                />
              ))}
            </div>
          </>
        ) : null}
      </section>

      {lightboxIndex != null ? (
        <div
          className="hall-lightbox fixed inset-0 z-[120] overflow-y-auto overscroll-contain"
          role="presentation"
          data-testid="hall-gallery-lightbox"
        >
          <div className="flex min-h-full items-center justify-center p-4 sm:p-6">
            <button
              type="button"
              className="fixed inset-0 bg-[rgba(40,25,20,0.72)] backdrop-blur-[3px]"
              aria-label={t("common.close")}
              onClick={closeLightbox}
            />
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={lightboxTitleId}
              tabIndex={-1}
              className="hall-lightbox-panel relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[var(--wesal-pink)] shadow-[0_24px_60px_rgba(40,25,20,0.35)]"
              onKeyDown={(event) => containDialogTab(event, event.currentTarget)}
            >
              <p id={lightboxTitleId} className="sr-only">
                {t("halls.gallery.openFull", { name: hallName })} —{" "}
                {lightboxIndex + 1} / {gallery.length}
              </p>
              <div className="relative min-h-0 flex-1 overflow-y-auto">
                <div className="relative aspect-[16/10] min-h-[200px] w-full sm:min-h-[300px]">
                  <HallImage
                    src={gallery[lightboxIndex] ?? HALL_IMAGE_PLACEHOLDER}
                    alt={`${hallName} — ${lightboxIndex + 1}`}
                    fill
                    priority
                    className="object-contain"
                    sizes="100vw"
                  />
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--wesal-border)] bg-white/95 px-4 py-3">
                <p className="text-sm font-medium text-[var(--wesal-text)]">
                  {lightboxIndex + 1} / {gallery.length}
                </p>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeLightbox}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--wesal-pink-soft)] text-lg text-[var(--wesal-maroon)]"
                  aria-label={t("common.close")}
                  data-testid="hall-gallery-lightbox-close"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
