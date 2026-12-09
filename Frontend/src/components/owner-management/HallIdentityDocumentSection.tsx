"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useT } from "@/i18n";
import {
  fetchIdentityDocumentUrl,
  uploadIdentityDocument,
} from "@/services/owner-identity-document";
import type { UserProfile } from "@/types/profile";

type HallIdentityDocumentSectionProps = {
  profile: UserProfile;
  reload: () => void;
};

const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const UPLOAD_ERROR_KEY = "owner.management.identity.errors.uploadFailed";

export default function HallIdentityDocumentSection({
  profile,
  reload,
}: HallIdentityDocumentSectionProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const uploaded = profile.isIdentityDocumentUploaded;

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  useEffect(() => {
    if (!viewing) return;

    let cancelled = false;

    void (async () => {
      try {
        const url = await fetchIdentityDocumentUrl();
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) setPreview(url);
        else {
          setViewing(false);
          setPreviewLoading(false);
          setError("owner.management.identity.errors.loadFailed");
        }
      } catch {
        if (!cancelled) {
          setPreview(null);
          setViewing(false);
          setPreviewLoading(false);
          setError("owner.management.identity.errors.loadFailed");
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [viewing]);

  const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    const mime = file.type.toLowerCase();
    if (!ACCEPTED_MIME.has(mime) || file.size > MAX_SIZE_BYTES) {
      setError("owner.management.identity.errors.invalidFile");
      setSuccess(false);
      return;
    }

    setBusy(true);
    setError(null);
    setSuccess(false);
    setPreview(null);
    setPreviewLoading(false);
    setViewing(false);
    try {
      const result = await uploadIdentityDocument(file);
      setSuccess(result.hasDocument);
      if (result.hasDocument) {
        await reload();
      }
    } catch {
      setError(UPLOAD_ERROR_KEY);
    } finally {
      setBusy(false);
    }
  };

  const onView = () => {
    if (viewing) {
      setPreview(null);
      setPreviewLoading(false);
      setViewing(false);
      return;
    }
    setError(null);
    setPreviewLoading(true);
    setViewing(true);
  };

  return (
    <section
      className="seeker-settings-card owner-identity-card"
      data-testid="owner-settings-identity"
    >
      <div>
        <h2 className="seeker-settings-section-title">
          {t("owner.management.identity.title")}
        </h2>
        <p className="seeker-settings-section-lead">
          {t("owner.management.identity.subtitle")}
        </p>
      </div>

      <div className="owner-identity-row">
        <span
          className={`owner-identity-status${uploaded ? " is-uploaded" : ""}`}
        >
          <span className="owner-identity-status-dot" aria-hidden="true" />
          {t(
            uploaded
              ? "owner.management.identity.uploaded"
              : "owner.management.identity.notUploaded",
          )}
        </span>
      </div>

      <div className={`grid w-full gap-1.5 px-1 ${uploaded ? "grid-cols-2" : "grid-cols-1"}`}>
        <input
          ref={inputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
          className="sr-only"
          data-testid="owner-identity-input"
          onChange={(event) => {
            void onPick(event);
          }}
        />
        <button
          type="button"
          className="btn-primary min-h-9 w-full justify-center px-2 text-center text-[0.72rem]"
          disabled={busy}
          aria-busy={busy || undefined}
          data-testid="owner-identity-pick"
          onClick={() => inputRef.current?.click()}
        >
          {busy
            ? t("owner.management.identity.uploading")
            : uploaded
              ? t("owner.management.identity.reupload")
              : t("owner.management.identity.upload")}
        </button>

        {uploaded ? (
          <button
            type="button"
            className="btn-outline min-h-9 w-full justify-center px-2 text-center text-[0.72rem]"
            disabled={busy || previewLoading}
            data-testid="owner-identity-view"
            onClick={onView}
          >
            {previewLoading
              ? t("common.loading")
              : viewing
                ? t("owner.management.identity.hide")
                : t("owner.management.identity.view")}
          </button>
        ) : null}
      </div>

      <p className="owner-identity-hint">
        {t("owner.management.identity.hint")}
      </p>

      {error ? (
        <p role="alert" className="seeker-settings-alert" data-testid="owner-identity-error">
          {t(error)}
        </p>
      ) : null}
      {success ? (
        <p role="status" className="seeker-settings-success" data-testid="owner-identity-success">
          {t("owner.management.identity.success")}
        </p>
      ) : null}

      {viewing ? (
        <div
          className="mt-3 flex max-h-[28rem] min-w-0 items-center justify-center overflow-auto rounded-xl border border-[var(--wesal-border)] bg-white/70 p-3"
          data-testid="owner-identity-preview"
        >
          {preview ? (
            <iframe
              src={preview}
              title={profile.fullName}
              className="h-full min-h-[24rem] w-full border-0"
            />
          ) : (
            <p className="text-sm text-[var(--wesal-muted)]">
              {t("owner.management.identity.previewUnavailable")}
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}