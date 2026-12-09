"use client";

import { useEffect, useState } from "react";
import { useT } from "@/i18n";
import {
  fetchAdminPhotographerIdentityUrl,
  type AdminSecureDocument,
} from "@/services/admin-documents";
import { DocumentLightbox } from "./DocumentLightbox";
import { IconIdCard, IconLock } from "./photographerDetailIcons";
import { SectionTitle } from "./SectionTitle";

export function PhotographerIdentityPanel(props: { userId: string; available: boolean }) {
  return (
    <PhotographerIdentityPanelContent key={props.userId + ":" + props.available} {...props} />
  );
}

function PhotographerIdentityPanelContent({
  userId,
  available,
}: {
  userId: string;
  available: boolean;
}) {
  const t = useT();
  const [doc, setDoc] = useState<AdminSecureDocument | null>(null);
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "error">(available ? "loading" : "idle");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    let activeUrl: string | null = null;
    void fetchAdminPhotographerIdentityUrl(userId)
      .then((next) => {
        if (cancelled) {
          if (next?.url) URL.revokeObjectURL(next.url);
          return;
        }
        if (!next?.url) {
          setPhase("error");
          return;
        }
        activeUrl = next.url;
        setDoc(next);
        setPhase("ready");
      })
      .catch(() => {
        if (!cancelled) setPhase("error");
      });
    return () => {
      cancelled = true;
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [available, userId]);

  return (
    <section className="acr-card acr-identity-card" data-testid="admin-photographer-identity">
      <div className="admin-coord-identity-head">
        <SectionTitle icon={<IconIdCard />}>
          {t("admin.photographers.detail.identityTitle")}
        </SectionTitle>
        <span className="admin-coord-sensitive-badge">
          {t("admin.photographers.detail.identitySensitive")}
        </span>
      </div>

      {!available ? (
        <p className="admin-coord-empty-hint">{t("admin.photographers.detail.docs.missing")}</p>
      ) : phase === "loading" ? (
        <div className="admin-coord-identity-frame animate-pulse" aria-busy="true" />
      ) : phase === "ready" && doc ? (
        <button
          type="button"
          className="admin-coord-identity-frame"
          onClick={() => setOpen(true)}
          data-testid="admin-photographer-identity-preview"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated blob */}
          <img
            src={doc.url}
            alt={t("admin.photographers.detail.docs.identityAlt")}
            className="admin-coord-identity-img"
          />
          <span className="admin-coord-identity-lock" aria-hidden="true">
            <IconLock />
          </span>
        </button>
      ) : (
        <p className="admin-coord-empty-hint" role="alert">
          {t("admin.photographers.detail.docs.errors.loadFailed")}
        </p>
      )}

      <p className="admin-coord-sensitive-hint">
        {t("admin.photographers.detail.sensitiveHint")}
      </p>

      {open && doc ? (
        <DocumentLightbox
          doc={doc}
          alt={t("admin.photographers.detail.docs.identityAlt")}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </section>
  );
}