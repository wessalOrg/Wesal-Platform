"use client";

import { useEffect, useId } from "react";
import { useT } from "@/i18n";
import type { AdminSecureDocument } from "@/services/admin-documents";

export function DocumentLightbox({
  doc,
  alt,
  onClose,
}: {
  doc: AdminSecureDocument;
  alt: string;
  onClose: () => void;
}) {
  const t = useT();
  const titleId = useId();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const isImage = doc.mimeType.startsWith("image/");

  return (
    <div className="admin-coord-lightbox" role="presentation">
      <button
        type="button"
        className="admin-coord-lightbox-backdrop"
        aria-label={t("common.close")}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="admin-coord-lightbox-dialog"
      >
        <p id={titleId} className="sr-only">
          {alt}
        </p>
        <div className="admin-coord-lightbox-body">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- authenticated blob
            <img src={doc.url} alt={alt} />
          ) : (
            <iframe src={doc.url} title={alt} />
          )}
        </div>
        <div className="admin-coord-lightbox-footer">
          <button type="button" className="admin-coord-lightbox-close" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
}