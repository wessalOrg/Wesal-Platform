"use client";

import { useEffect, useRef } from "react";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/body-scroll-lock";
import { notifyConversationViewingChanged } from "@/lib/conversation-viewing";
import { containDialogTab, isUsableDialogFocusTarget } from "@/lib/dialog-focus";
import { useT } from "@/i18n";

type ChatImageLightboxProps = {
  src: string;
  alt: string;
  onClose: () => void;
};

export default function ChatImageLightbox({ src, alt, onClose }: ChatImageLightboxProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal(); lockBodyScroll(); notifyConversationViewingChanged();
    return () => {
      dialog?.close(); unlockBodyScroll(); notifyConversationViewingChanged();
      if (trigger && isUsableDialogFocusTarget(trigger)) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="fixed inset-0 z-[120] m-0 h-full max-h-none w-full max-w-none border-0 bg-black/70 p-4 open:flex open:items-center open:justify-center backdrop:bg-transparent"
      aria-modal="true"
      aria-label={t("messages.imageLightbox")}
      onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); containDialogTab(event, event.currentTarget); }}
      onCancel={event => { event.preventDefault(); onClose(); }}
      data-testid="chat-image-lightbox"
    >
      <button
        type="button"
        className="absolute inset-0 cursor-zoom-out"
        aria-label={t("common.close")}
        onClick={onClose}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- blob / uploaded receipt */}
      <img
        src={src}
        alt={alt}
        className="relative z-10 max-h-[90svh] max-w-full rounded-xl object-contain shadow-[0_18px_44px_rgba(0,0,0,0.35)]"
      />
    </dialog>
  );
}
