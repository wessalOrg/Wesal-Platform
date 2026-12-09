export function isUsableDialogFocusTarget(element: HTMLElement): boolean {
  const style = getComputedStyle(element);
  return element.isConnected && !element.closest('[inert],[hidden],[aria-hidden="true"]') &&
    !element.matches(':disabled,[aria-disabled="true"]') && element.getClientRects().length > 0 &&
    style.visibility === "visible" && style.opacity !== "0";
}

export function dialogFocusTargets(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]'))
    .filter(element => element.tabIndex >= 0 && isUsableDialogFocusTarget(element));
}

/** Keep Tab inside the active dialog, including native dialogs with a single control. */
export function containDialogTab(event: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault">, dialog: HTMLElement): void {
  if (event.key !== "Tab") return;
  const targets = dialogFocusTargets(dialog), first = targets[0], last = targets.at(-1);
  if (!first || !dialog.contains(document.activeElement) ||
    event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
    event.preventDefault(); (event.shiftKey ? last : first)?.focus({ preventScroll: true });
    if (!first) dialog.focus({ preventScroll: true });
  }
}
