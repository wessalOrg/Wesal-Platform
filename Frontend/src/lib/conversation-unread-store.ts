import {
  isCurrentAuthenticatedAccount, type AuthenticatedAccount, subscribeAuthenticatedAccount,
} from "@/lib/authenticated-account";
import { isConversationActivelyViewed } from "@/lib/conversation-viewing";
import { isSameUserId } from "@/lib/current-user";
import { createRequestScope } from "@/lib/request-scope";
import { createMessageDeliveryLedger } from "@/lib/message-delivery-ledger";
import { fetchUnreadConversationCount } from "@/services/conversations";
import {
  subscribeConversationReconnect, subscribeIncomingMessages, subscribeUnreadCounts,
} from "@/services/conversation-realtime";

export type UnreadCounterKind = "professional" | "general";
type Snapshot = {
  account: AuthenticatedAccount | null;
  kind: UnreadCounterKind | null;
  count: number | null;
  refreshing: boolean;
  failed: boolean;
};
type Run = { dirty: boolean; controller: AbortController | null; promise: Promise<void> };
type Counter = {
  account: AuthenticatedAccount;
  kind: UnreadCounterKind;
  scope: ReturnType<typeof createRequestScope>;
  revision: number;
  run: Run | null;
  consumers: Map<symbol, number>;
  timer: number | null;
  cleanup: () => void;
  deliveries: ReturnType<typeof createMessageDeliveryLedger>;
};

const EMPTY: Snapshot = { account: null, kind: null, count: null, refreshing: false, failed: false };
let snapshot = EMPTY;
let active: Counter | null = null;
const listeners = new Set<() => void>();
export const readUnreadCounter = () => snapshot;
export const serverUnreadCounter = () => EMPTY;
export function subscribeUnreadCounter(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const current = (counter: Counter) => active === counter && counter.scope.isActive() && isCurrentAuthenticatedAccount(counter.account);

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach(listener => listener());
}
function update(counter: Counter, change: Partial<Snapshot>) {
  if (current(counter)) publish({ ...snapshot, ...change });
}

/** One in-flight request and at most one trailing reconciliation per continuous login. */
function reconcile(counter: Counter): Promise<void> {
  if (!current(counter)) return Promise.resolve();
  counter.revision += 1;
  if (counter.run) {
    counter.run.dirty = true;
    return counter.run.promise;
  }
  let complete = () => {};
  const run: Run = { dirty: true, controller: null, promise: new Promise<void>(resolve => { complete = resolve; }) };
  counter.run = run;
  update(counter, { refreshing: true, failed: false });
  // StrictMode can dispose the first lifecycle before a network request is dispatched.
  void Promise.resolve().then(async () => {
    try {
      while (current(counter) && counter.run === run && run.dirty) {
        run.dirty = false;
        const revision = counter.revision;
        const controller = new AbortController();
        run.controller = controller;
        try {
          const count = await fetchUnreadConversationCount(controller.signal);
          if (current(counter) && !controller.signal.aborted && revision === counter.revision) {
            update(counter, { count, failed: false });
          }
        } catch {
          if (current(counter) && !controller.signal.aborted && revision === counter.revision) {
            // Retain only this login's last confirmed total; unknown never becomes zero.
            update(counter, { failed: true });
          }
        }
      }
    } finally {
      if (current(counter) && counter.run === run) {
        counter.run = null;
        update(counter, { refreshing: false });
      }
      complete();
    }
  });
  return run.promise;
}

function dispose(counter: Counter) {
  counter.scope.dispose();
  counter.run?.controller?.abort();
  if (counter.timer !== null) window.clearInterval(counter.timer);
  counter.cleanup();
  counter.deliveries.clear();
  if (active === counter) { active = null; publish(EMPTY); }
}

function poll(counter: Counter) {
  if (counter.timer !== null) window.clearInterval(counter.timer);
  const interval = Math.min(...counter.consumers.values());
  counter.timer = window.setInterval(() => {
    if (document.visibilityState === "visible") void reconcile(counter);
  }, interval);
}

export function retainUnreadCounter(account: AuthenticatedAccount, kind: UnreadCounterKind, interval: number): () => void {
  if (!isCurrentAuthenticatedAccount(account)) return () => undefined;
  if (active && (active.account !== account || active.kind !== kind)) dispose(active);
  if (!active) {
    const counter: Counter = {
      account, kind, scope: createRequestScope(), revision: 0, run: null,
      consumers: new Map(), timer: null, cleanup: () => undefined,
      deliveries: createMessageDeliveryLedger(),
    };
    active = counter;
    counter.scope.activate();
    publish({ ...EMPTY, account, kind });
    const invalidate = () => { if (current(counter)) void reconcile(counter); };
    const visibility = () => { if (document.visibilityState === "visible") invalidate(); };
    const unsubscribers = [
      subscribeAuthenticatedAccount(() => { if (!isCurrentAuthenticatedAccount(account)) dispose(counter); }),
      subscribeIncomingMessages(payload => {
        if (!current(counter) || isSameUserId(payload.message.senderUserId, account.userId)) return;
        if (counter.deliveries.accept(payload.conversationId, payload.message.id) === "duplicate") return;
        if (!isConversationActivelyViewed(payload.conversationId, account)) invalidate();
      }),
      // Push totals have no declared category scope/revision: reconcile via the role's REST APIs.
      subscribeUnreadCounts(invalidate),
      subscribeConversationReconnect(invalidate),
    ];
    document.addEventListener("visibilitychange", visibility);
    counter.cleanup = () => {
      unsubscribers.forEach(unsubscribe => unsubscribe());
      document.removeEventListener("visibilitychange", visibility);
    };
    void reconcile(counter);
  }
  const counter = active;
  const consumer = Symbol("unread-counter-consumer");
  counter.consumers.set(consumer, interval);
  poll(counter);
  return () => {
    counter.consumers.delete(consumer);
    if (!current(counter)) return;
    if (!counter.consumers.size) dispose(counter);
    else poll(counter);
  };
}

export function refreshAccountUnreadCount(account: AuthenticatedAccount | null, kind?: UnreadCounterKind): Promise<void> {
  return account && active?.account === account && (!kind || active.kind === kind)
    ? reconcile(active) : Promise.resolve();
}

/** Compatibility for an explicitly complete aggregate, never a per-conversation delta. */
export function applyAccountUnreadCount(count: number, account: AuthenticatedAccount | null) {
  if (!Number.isSafeInteger(count) || count < 0 || !account || active?.account !== account || !current(active)) return;
  update(active, { count, failed: false });
  void reconcile(active);
}
