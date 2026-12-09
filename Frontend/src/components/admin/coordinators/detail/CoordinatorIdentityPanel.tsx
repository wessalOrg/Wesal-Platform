"use client";

import { useEffect, useState } from "react";
import { useT } from "@/i18n";
import {
  fetchAdminCoordinatorIdentityUrl,
  type AdminSecureDocument,
} from "@/services/admin-documents";
import { DocumentLightbox } from "./DocumentLightbox";
import { IconIdCard, IconLock } from "./coordinatorDetailIcons";
import { SectionTitle } from "./SectionTitle";

export function CoordinatorIdentityPanel(props: { userId: string; available: boolean }) {
  return (
    <CoordinatorIdentityPanelContent key={props.userId + ":" + props.available} {...props} />
  );
}

function CoordinatorIdentityPanelContent({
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
    void fetchAdminCoordinatorIdentityUrl(userId)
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
    <section
      className="acr-card acr-identity-card"
      data-testid="admin-coordinator-identity"
    >
      <div className="admin-coord-identity-head">
        <SectionTitle icon={<IconIdCard />}>
          {t("admin.coordinators.detail.identityTitle")}
        </SectionTitle>
        <span className="admin-coord-sensitive-badge">
          {t("admin.coordinators.detail.identitySensitive")}
        </span>
      </div>

      {!available ? (
        <p className="admin-coord-empty-hint">{t("admin.coordinators.detail.docs.missing")}</p>
      ) : phase === "loading" ? (
        <div className="admin-coord-identity-frame animate-pulse" aria-busy="true" />
      ) : phase === "ready" && doc ? (
        <button
          type="button"
          className="admin-coord-identity-frame"
          onClick={() => setOpen(true)}
          data-testid="admin-coordinator-identity-preview"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated blob */}
          <img
            src={doc.url}
            alt={t("admin.coordinators.detail.docs.identityAlt")}
            className="admin-coord-identity-img"
          />
          <span className="admin-coord-identity-lock" aria-hidden="true">
            <IconLock />
          </span>
        </button>
      ) : (
        <p className="admin-coord-empty-hint" role="alert">
          {t("admin.coordinators.detail.docs.errors.loadFailed")}
        </p>
      )}

      <p className="admin-coord-sensitive-hint">
        {t("admin.coordinators.detail.identitySensitiveHint")}
      </p>

      {open && doc ? (
        <DocumentLightbox
          doc={doc}
          alt={t("admin.coordinators.detail.docs.identityAlt")}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </section>
  );
}