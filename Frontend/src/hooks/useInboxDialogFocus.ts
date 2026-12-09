"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/body-scroll-lock";
import { containDialogTab, dialogFocusTargets, isUsableDialogFocusTarget } from "@/lib/dialog-focus";

/** The inbox already has a blocking backdrop. Keep its keyboard scope equally modal. */
export function useInboxDialogFocus(ref: RefObject<HTMLDivElement | null>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  const generation = useRef<symbol | null>(null);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!open || !panel) return;
    const lease = Symbol("inbox-focus");
    generation.current = lease;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previous = new Map<HTMLElement, boolean>();
    const isolate = () => {
      for (const child of document.body.children) {
        if (!(child instanceof HTMLElement) || child.contains(panel) || previous.has(child)) continue;
        previous.set(child, child.inert); child.inert = true;
      }
    };
    isolate();
    const observer = new MutationObserver(isolate);
    observer.observe(document.body, { childList: true });
    lockBodyScroll();
    const focusFirst = () => (dialogFocusTargets(panel)[0] ?? panel).focus({ preventScroll: true });
    panel.querySelector<HTMLElement>('[data-testid="messages-inbox-close"]')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      // Native offer/image dialogs own their own focus and Escape while above this panel.
      if (event.defaultPrevented || document.querySelector("dialog:modal")) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close.current(); return; }
      containDialogTab(event, panel);
    };
    const onFocus = (event: FocusEvent) => {
      if (!document.querySelector("dialog:modal") && event.target instanceof Node && !panel.contains(event.target)) focusFirst();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", onKey); document.removeEventListener("focusin", onFocus);
      previous.forEach((inert, element) => { element.inert = inert; });
      unlockBodyScroll();
      queueMicrotask(() => {
        if (generation.current !== lease || document.querySelector("dialog:modal")) return;
        const target = trigger && isUsableDialogFocusTarget(trigger) ? trigger : document.querySelector<HTMLElement>('[data-testid="navbar-messages-trigger"]');
        if (target && isUsableDialogFocusTarget(target)) target.focus({ preventScroll: true });
      });
    };
  }, [open, ref]);
}
