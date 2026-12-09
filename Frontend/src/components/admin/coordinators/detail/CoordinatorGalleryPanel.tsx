"use client";

import { useEffect, useState } from "react";
import { useT } from "@/i18n";
import { DEMO_COORDINATOR_REQUEST_ID } from "@/services/admin-coordinators";
import {
  fetchAdminCoordinatorShopPhotoUrl,
  fetchAdminCoordinatorWorkPhotoUrl,
  fetchDemoCoordinatorGalleryFrame,
  type AdminSecureDocument,
} from "@/services/admin-documents";
import type { AdminCoordinatorRequestDetail } from "@/types/admin-coordinators";
import { DocumentLightbox } from "./DocumentLightbox";
import { IconImages } from "./coordinatorDetailIcons";
import { SectionTitle } from "./SectionTitle";

type GalleryItem = {
  key: string;
  available: boolean;
  altKey: string;
  load: () => Promise<AdminSecureDocument | null>;
};

export function galleryItemsFor(detail: AdminCoordinatorRequestDetail): GalleryItem[] {
  if (detail.userId === DEMO_COORDINATOR_REQUEST_ID) {
    return [1, 2, 3, 4, 5].map((index) => ({
      key: `${detail.userId}-demo-${index}`,
      available: true,
      altKey: "admin.coordinators.detail.galleryTitle",
      load: () => fetchDemoCoordinatorGalleryFrame(index),
    }));
  }
  if (detail.businessType === "Shop") {
    return [
      {
        key: `${detail.userId}-shop`,
        available: detail.hasShopPhoto,
        altKey: "admin.coordinators.detail.docs.shopPhotoAlt",
        load: () => fetchAdminCoordinatorShopPhotoUrl(detail.userId),
      },
    ];
  }
  return [
    {
      key: `${detail.userId}-work-1`,
      available: detail.hasWorkPhoto1,
      altKey: "admin.coordinators.detail.docs.workPhoto1Alt",
      load: () => fetchAdminCoordinatorWorkPhotoUrl(detail.userId, 1),
    },
    {
      key: `${detail.userId}-work-2`,
      available: detail.hasWorkPhoto2,
      altKey: "admin.coordinators.detail.docs.workPhoto2Alt",
      load: () => fetchAdminCoordinatorWorkPhotoUrl(detail.userId, 2),
    },
  ];
}

export function CoordinatorGalleryPanel({ detail }: { detail: AdminCoordinatorRequestDetail }) {
  return (
    <CoordinatorGalleryPanelContent
      key={`${detail.userId}:${detail.businessType}:${detail.hasShopPhoto}:${detail.hasWorkPhoto1}:${detail.hasWorkPhoto2}`}
      detail={detail}
    />
  );
}

function CoordinatorGalleryPanelContent({ detail }: { detail: AdminCoordinatorRequestDetail }) {
  const t = useT();
  const [items] = useState(() => galleryItemsFor(detail));
  const [docs, setDocs] = useState<(AdminSecureDocument | null)[]>([]);
  const [loading, setLoading] = useState(items.length > 0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    const currentItems = items;
    void Promise.all(
      currentItems.map(async (item) => {
        if (!item.available) return null;
        try {
          const doc = await item.load();
          if (doc?.url) createdUrls.push(doc.url);
          return doc;
        } catch {
          return null;
        }
      }),
    ).then((next) => {
      if (cancelled) {
        createdUrls.forEach((url) => URL.revokeObjectURL(url));
        return;
      }
      setDocs(next);
      setLoading(false);
    });
    return () => {
      cancelled = true;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [items]);

  const readyIndexes = docs
    .map((doc, index) => (doc?.url ? index : -1))
    .filter((index) => index >= 0);
  const featuredIndex = readyIndexes[0] ?? -1;
  const thumbIndexes = readyIndexes.slice(1);
  const missing = items.every((item) => !item.available);
  const photoCount = Math.max(readyIndexes.length, items.filter((item) => item.available).length);

  return (
    <section className="acr-card acr-gallery-card">
      <SectionTitle icon={<IconImages />}>
        {t("admin.coordinators.detail.galleryCount", { count: String(photoCount || 0) })}
      </SectionTitle>

      {missing ? (
        <p className="admin-coord-empty-hint">{t("admin.coordinators.detail.docs.missing")}</p>
      ) : loading ? (
        <div className="admin-coord-mosaic admin-coord-mosaic--loading" aria-busy="true">
          <div className="admin-coord-mosaic-featured animate-pulse" />
          <div className="admin-coord-mosaic-thumbs">
            <div className="admin-coord-mosaic-thumb animate-pulse" />
            <div className="admin-coord-mosaic-thumb animate-pulse" />
            <div className="admin-coord-mosaic-thumb animate-pulse" />
            <div className="admin-coord-mosaic-thumb animate-pulse" />
          </div>
        </div>
      ) : (
        <div className="admin-coord-mosaic">
          <button
            type="button"
            className="admin-coord-mosaic-featured"
            disabled={featuredIndex < 0}
            onClick={() => {
              if (featuredIndex >= 0) setLightboxIndex(featuredIndex);
            }}
            data-testid="admin-coordinator-gallery-featured"
          >
            {featuredIndex >= 0 && docs[featuredIndex] ? (
              // eslint-disable-next-line @next/next/no-img-element -- authenticated blob
              <img
                src={docs[featuredIndex]!.url}
                alt={t(items[featuredIndex]?.altKey ?? "admin.coordinators.detail.galleryTitle")}
              />
            ) : (
              <span className="admin-coord-mosaic-placeholder">—</span>
            )}
          </button>
          <div className="admin-coord-mosaic-thumbs">
            {[0, 1, 2, 3].map((slot) => {
              const index = thumbIndexes[slot];
              const doc = index !== undefined ? docs[index] : null;
              const isOverflow = slot === 3 && thumbIndexes.length > 4;
              return (
                <button
                  key={`thumb-${slot}`}
                  type="button"
                  className="admin-coord-mosaic-thumb"
                  disabled={!doc}
                  onClick={() => {
                    if (index !== undefined) setLightboxIndex(index);
                  }}
                >
                  {doc ? (
                    // eslint-disable-next-line @next/next/no-img-element -- authenticated blob
                    <img src={doc.url} alt="" />
                  ) : (
                    <span className="admin-coord-mosaic-placeholder" />
                  )}
                  {isOverflow ? (
                    <span className="admin-coord-mosaic-more">+{thumbIndexes.length - 3}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        className="admin-coord-fullsize-btn"
        disabled={featuredIndex < 0}
        data-testid="admin-coordinator-gallery-fullsize"
        onClick={() => {
          if (featuredIndex >= 0) setLightboxIndex(featuredIndex);
        }}
      >
        {t("admin.coordinators.detail.viewFullSize")}
      </button>

      {lightboxIndex !== null && docs[lightboxIndex] ? (
        <DocumentLightbox
          doc={docs[lightboxIndex]!}
          alt={t(items[lightboxIndex]?.altKey ?? "admin.coordinators.detail.galleryTitle")}
          onClose={() => setLightboxIndex(null)}
        />
      ) : null}
    </section>
  );
}