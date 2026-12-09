import {
  isCurrentAuthenticatedAccount,
  readAuthenticatedAccount,
  subscribeAuthenticatedAccount,
  type AuthenticatedAccount,
} from "@/lib/authenticated-account";

type ConversationView = {
  token: symbol;
  account: AuthenticatedAccount;
  conversationId: string;
  element: HTMLElement;
  surface: "page" | "widget";
};

type ConversationViewingSnapshot = {
  account: AuthenticatedAccount | null;
  conversationId: string | null;
  token: symbol | null;
  generation: number;
};

const EMPTY: ConversationViewingSnapshot = { account: null, conversationId: null, token: null, generation: 0 };
let snapshot = EMPTY;
const views = new Map<symbol, ConversationView>();
const listeners = new Set<() => void>();
const readListeners = new Set<(account: AuthenticatedAccount, conversationId: string) => void>();
let stopListening: (() => void) | null = null;

function displayed(view: ConversationView): boolean {
  if (document.visibilityState !== "visible" || !isCurrentAuthenticatedAccount(view.account) || !view.element.isConnected) return false;
  const modal = document.querySelector("dialog:modal");
  if (modal && !modal.contains(view.element)) return false;
  const rect = view.element.getBoundingClientRect();
  if (!view.element.getClientRects().length || rect.width <= 0 || rect.height <= 0 ||
      rect.bottom <= 0 || rect.right <= 0 || rect.top >= window.innerHeight || rect.left >= window.innerWidth) return false;
  for (let node: HTMLElement | null = view.element; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (node.hidden || node.inert || node.getAttribute("aria-hidden") === "true" ||
        style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") return false;
  }
  return true;
}

function activeView(): ConversationView | null {
  if (typeof document === "undefined") return null;
  let active: ConversationView | null = null;
  for (const view of views.values()) {
    if (!displayed(view)) continue;
    // An open floating conversation owns reading while the page remains mounted behind it.
    if (!active || view.surface === "widget" || active.surface !== "widget") active = view;
  }
  return active;
}

function refresh() {
  const active = activeView();
  const account = active?.account ?? null;
  const token = active?.token ?? null;
  if (snapshot.account === account && snapshot.token === token) return;
  snapshot = { account, token, conversationId: active?.conversationId ?? null, generation: snapshot.generation + 1 };
  listeners.forEach(listener => listener());
}

function listen() {
  if (stopListening || typeof window === "undefined") return;
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("resize", refresh);
  window.addEventListener("scroll", refresh, true);
  const unsubscribe = subscribeAuthenticatedAccount(refresh);
  stopListening = () => {
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("resize", refresh);
    window.removeEventListener("scroll", refresh, true);
    unsubscribe();
  };
}

function releaseListeners() {
  if (views.size || listeners.size || !stopListening) return;
  stopListening();
  stopListening = null;
}

export function subscribeConversationViewing(listener: () => void): () => void {
  listeners.add(listener);
  listen();
  return () => { listeners.delete(listener); releaseListeners(); };
}

export const readConversationViewing = () => snapshot;
export const serverConversationViewing = () => EMPTY;
/** Native modal dialogs obscure/inert the conversation without setting ancestor inert attributes. */
export const notifyConversationViewingChanged = () => refresh();

export function registerConversationView(view: ConversationView): () => void {
  views.set(view.token, view);
  listen();
  const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(refresh) : null;
  resize?.observe(view.element);
  const intersection = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(refresh) : null;
  intersection?.observe(view.element);
  const mutation = new MutationObserver(refresh);
  for (let node: HTMLElement | null = view.element; node; node = node.parentElement) {
    mutation.observe(node, { attributes: true, attributeFilter: ["hidden", "inert", "aria-hidden", "class", "style"] });
  }
  refresh();
  return () => {
    resize?.disconnect();
    intersection?.disconnect();
    mutation.disconnect();
    views.delete(view.token);
    refresh();
    releaseListeners();
  };
}

/** Event handlers recheck the actual DOM, before React effects/observers have necessarily run. */
export function isConversationActivelyViewed(conversationId: string, account = readAuthenticatedAccount()): boolean {
  const active = activeView();
  return Boolean(account && active?.account === account && active.conversationId === conversationId);
}

export function captureConversationView(view: ConversationViewingSnapshot): () => boolean {
  return () => snapshot === view && view.account !== null &&
    activeView()?.token === view.token && isConversationActivelyViewed(view.conversationId ?? "", view.account);
}

export function subscribeConversationRead(listener: (account: AuthenticatedAccount, conversationId: string) => void): () => void {
  readListeners.add(listener);
  return () => { readListeners.delete(listener); };
}

export function confirmConversationRead(view: ConversationViewingSnapshot): void {
  const current = captureConversationView(view);
  if (!view.account || !view.conversationId || !current()) return;
  const { account, conversationId } = view;
  readListeners.forEach(listener => { if (current()) listener(account, conversationId); });
}
