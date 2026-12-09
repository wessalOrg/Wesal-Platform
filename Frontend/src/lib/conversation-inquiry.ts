import { isCurrentAuthenticatedAccount, subscribeAuthenticatedAccount, type AuthenticatedAccount } from "@/lib/authenticated-account";
import type { ConversationContentLink, ConversationContentLinkTracker } from "@/services/conversations";

type InquirySnapshot = { owner: symbol | null; key: string | null; attempt: symbol | null; pending: boolean; error: string | null };
const EMPTY: InquirySnapshot = { owner: null, key: null, attempt: null, pending: false, error: null };
let snapshot = EMPTY;
const listeners = new Set<() => void>();
type Inquiry = { owner: symbol; key: string; current: () => boolean; cancel: () => void };
let active: Inquiry | null = null;

function publish(next: InquirySnapshot) {
  snapshot = next;
  listeners.forEach(listener => listener());
}
export const readConversationInquiry = () => snapshot;
export const serverConversationInquiry = () => EMPTY;
export function subscribeConversationInquiry(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** A newer explicit inquiry owns navigation across all post, offer and profile buttons. */
export function beginConversationInquiry(
  owner: symbol, account: AuthenticatedAccount, key: string, valid: () => boolean,
  operations?: Set<{ cancel: () => void }>,
) {
  if (!valid() || !isCurrentAuthenticatedAccount(account)) return null;
  if (active?.owner === owner && active.key === key && active.current()) return null;
  active?.cancel();
  const controller = new AbortController();
  const attempt = Symbol(key);
  let unsubscribe = () => {};
  let finished = false;
  let closed = false;
  let handedOff = false;
  const background = new Set<ConversationContentLink>();
  const owned = () => !closed && !controller.signal.aborted && (handedOff || valid()) && isCurrentAuthenticatedAccount(account);
  const close = () => {
    if (closed) return;
    closed = true;
    unsubscribe();
    operations?.delete(inquiry);
    background.clear();
    if (active === inquiry) active = null;
  };
  const inquiry: Inquiry = {
    owner, key,
    current: () => active === inquiry && !finished && owned(),
    cancel() {
      if (closed) return;
      const wasActive = active === inquiry;
      close();
      controller.abort();
      if (wasActive) publish(EMPTY);
    },
  };
  active = inquiry;
  operations?.add(inquiry);
  unsubscribe = subscribeAuthenticatedAccount(() => { if (!owned()) inquiry.cancel(); });
  publish({ owner, key, attempt, pending: true, error: null });
  const trackLink: ConversationContentLinkTracker = (link, request) => {
    if (!inquiry.current() || background.has(link)) return;
    background.add(link);
    const settled = () => {
      if (closed) return;
      background.delete(link);
      if (!owned()) inquiry.cancel();
      else if (finished && background.size === 0) close();
    };
    // A linking result never owns navigation, context, draft or UI errors.
    // Both outcomes release the lease; neither automatically retries a POST.
    try { void request().then(settled, settled); }
    catch { settled(); }
  };
  return {
    attempt,
    signal: controller.signal,
    current: inquiry.current,
    cancel: inquiry.cancel,
    trackLink,
    /** A successful UI handoff may intentionally unmount its initiating dialog.
     * Outstanding links still belong to this login, not that dialog's lifetime. */
    handOff() {
      if (!inquiry.current()) return false;
      handedOff = true;
      operations?.delete(inquiry);
      return true;
    },
    finish(error: string | null = null) {
      if (closed || finished) return;
      const showResult = inquiry.current();
      finished = true;
      if (active === inquiry) active = null;
      if (showResult) publish({ owner, key, attempt, pending: false, error });
      // Opening is complete, but every outstanding link still owns this login.
      if (background.size === 0) close();
    },
  };
}

export function cancelConversationInquiry(owner: symbol) {
  if (active?.owner === owner) active.cancel();
  else if (snapshot.owner === owner) publish(EMPTY);
}
export function clearConversationInquiryError(owner: symbol) {
  if (snapshot.owner === owner && snapshot.error) publish({ ...snapshot, error: null });
}
