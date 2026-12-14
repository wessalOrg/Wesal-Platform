import { ApiError, isUnauthorizedApiError } from '@/lib/api-error';
import { isCurrentNotificationAccount, subscribeNotificationAccount, type NotificationAccount } from '@/lib/notification-account';
import { listPlatformNotifications, replacePlatformNotifications, markPlatformNotificationIdsRead, markPlatformNotificationRead, subscribePlatformNotifications } from '@/lib/platform-notifications-store';
import { fetchNotificationsUnreadCount, fetchServerNotifications, markAllServerNotificationsRead, markServerNotificationRead } from '@/services/notifications';
import type { NotificationAudience, PlatformNotification } from '@/types/platform-notification';

type NotificationRequestSnapshot = {
  items: PlatformNotification[]; page: number; totalCount: number | null; totalPages: number;
  hasMore: boolean; loading: boolean; error: 'initial' | 'more' | null; unreadCount: number | null;
  readError?: { id: string | null; key: string } | null; readAllPending?: boolean;
};
const EMPTY: NotificationRequestSnapshot = { items: [], page: 0, totalCount: null, totalPages: 0,
  hasMore: false, loading: false, error: null, unreadCount: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
export function subscribeNotificationRequests(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function readNotificationRequests(account: NotificationAccount | null): NotificationRequestSnapshot {
  return currentNotificationRequests(account)?.snapshot ?? EMPTY;
}
export const serverNotificationRequests = () => EMPTY;
export function orderNotifications(items: PlatformNotification[]) {
  return [...new Map(items.map(item => [item.id, item])).values()].sort((a, b) =>
    Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
}

/** Shared pages and read overlays live only for one continuous authenticated login. */
class NotificationRequests {
  private controller = new AbortController();
  private consumers = 0;
  private hydratedAt = 0;
  private list: Promise<void> | null = null;
  private eventRequestRefresh: Promise<void> | null = null;
  private eventRequestRevision = 0;
  private unread: Promise<number> | null = null;
  private unreadVersion = 0;
  private requestSequence = 0;
  private allReadThrough = 0;
  private readSequence = 0;
  private allReadVersion = 0;
  private pendingReadAll = false;
  private bulkReadPages: Set<number> | null = null;
  private readIds = new Set<string>();
  // Pending read overlays are derived for display and never written to the durable cache.
  private baseItems: PlatformNotification[] = [];
  private authoritativeUnread: number | null = null;
  private readErrors = new Map<string, { id: string | null; key: string; version: number; audience?: NotificationAudience }>();
  private writes = new Map<string, Promise<number>>();
  private unsubscribe: () => void;
  private unsubscribeStore: () => void;
  snapshot: NotificationRequestSnapshot = EMPTY;

  private publishReads() {
    const items = this.baseItems.map(item => this.readIds.has(item.id) || this.writes.has(item.id) || this.pendingReadAll
      ? { ...item, is_read: true } : item);
    const pendingUnread = this.baseItems.filter(item => !item.is_read && !this.readIds.has(item.id) && this.writes.has(item.id)).length;
    this.update({ items, readAllPending: this.pendingReadAll,
      unreadCount: this.pendingReadAll ? 0 : this.authoritativeUnread === null ? null : Math.max(0, this.authoritativeUnread - pendingUnread),
      readError: this.readErrors.values().next().value ?? null });
  }
  private persistReads() {
    if (!this.snapshot.page) return;
    replacePlatformNotifications(this.baseItems.map(item => this.readIds.has(item.id) ? { ...item, is_read: true } : item), this.account);
  }
  dismissReadError = () => {
    const error = this.snapshot.readError;
    if (!this.current() || !error) return;
    this.readErrors.delete(error.id ?? 'all'); this.publishReads();
  };
  retryRead = (error = this.snapshot.readError) => {
    const failure = error && this.readErrors.get(error.id ?? 'all');
    return failure && failure === error ? this.markRead(failure.id ?? undefined, failure.audience) : Promise.resolve(-1);
  };


  constructor(readonly account: NotificationAccount) {
    this.unsubscribe = subscribeNotificationAccount(() => { if (!isCurrentNotificationAccount(account)) this.dispose(); });
    let localIds = new Set(listPlatformNotifications(undefined, account).filter(item => item.id.startsWith('notify-')).map(item => item.id));
    this.unsubscribeStore = subscribePlatformNotifications(() => {
      if (!this.current()) return;
      const next = new Set(listPlatformNotifications(undefined, account).filter(item => item.id.startsWith('notify-')).map(item => item.id));
      const received = [...next].some(id => !localIds.has(id)); localIds = next;
      if (received) { this.unreadVersion += 1; void this.afterPendingUnread(); }
    });
    document.addEventListener('visibilitychange', this.onVisible);
  }
  current = () => !this.controller.signal.aborted && isCurrentNotificationAccount(this.account);
  private update(patch: Partial<NotificationRequestSnapshot>) {
    if (!this.current()) return;
    this.snapshot = { ...this.snapshot, ...patch }; emit();
  }
  private onVisible = () => {
    if (this.current() && document.visibilityState === 'visible') {
      void this.refreshList(true).then(() => this.refreshUnread());
    }
  };
  retain() {
    this.consumers += 1;
    return () => { this.consumers -= 1; if (this.consumers === 0) this.dispose(); };
  }
  private dispose() {
    if (this.controller.signal.aborted) return;
    this.controller.abort(); this.unsubscribe(); this.unsubscribeStore();
    this.writes.clear(); this.readErrors.clear(); this.baseItems = []; this.readIds.clear(); this.bulkReadPages = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    if (requests.get(this.account) === this) requests.delete(this.account);
    emit();
  }
  refreshList(force = false): Promise<void> {
    if (!this.current()) return Promise.resolve();
    if (this.list) return this.list;
    if (!force && this.hydratedAt && Date.now() - this.hydratedAt < 30_000) return Promise.resolve();
    return this.load(1);
  }
  loadMore(): Promise<void> {
    if (!this.current() || !this.snapshot.hasMore) return Promise.resolve();
    if (this.list) return this.list;
    return this.load(this.snapshot.page + 1);
  }
  /**
   * Hub `NotificationReceived` has no notification ID. Coalesce a page-1 REST refresh
   * (after any in-flight list) instead of inventing feed identities.
   */
  refreshEventRequests(): Promise<void> {
    if (!this.current()) return Promise.resolve();
    this.eventRequestRevision += 1;
    this.unreadVersion += 1;
    if (this.eventRequestRefresh) return this.eventRequestRefresh;
    this.eventRequestRefresh = (async () => {
      if (this.list) await this.list;
      let revision: number;
      do {
        if (!this.current()) return;
        revision = this.eventRequestRevision;
        await this.refreshList(true);
        await this.afterPendingUnread();
      } while (this.current() && revision !== this.eventRequestRevision);
    })().finally(() => { this.eventRequestRefresh = null; });
    return this.eventRequestRefresh;
  }
  retry = () => this.snapshot.error === 'more' ? this.loadMore() : this.refreshList(true);
  private load(page: number): Promise<void> {
    if (this.pendingReadAll) this.bulkReadPages?.add(page);
    const sequence = ++this.requestSequence;
    this.update({ loading: true, error: null });
    this.list = fetchServerNotifications(page, 40, this.controller.signal).then(result => {
      if (!this.current()) return;
      const rows = result.items.map(item => this.readIds.has(item.id) || sequence <= this.allReadThrough
        ? { ...item, is_read: true } : item);
      const items = orderNotifications([...this.baseItems, ...rows]);
      this.baseItems = items;
      rows.forEach(item => { if (item.is_read) this.readErrors.delete(item.id); });
      const loadedPage = Math.max(this.snapshot.page, result.pageNumber);
      this.update({ items, page: loadedPage, totalCount: result.totalCount, totalPages: result.totalPages,
        hasMore: loadedPage < result.totalPages, loading: false, error: null });
      // Keep the durable cache bounded; the complete loaded feed lives in this session entry.
      this.publishReads();
      this.persistReads();
      this.hydratedAt = Date.now();
    }).catch(() => { this.update({ loading: false, error: page === 1 ? 'initial' : 'more' }); })
      .finally(() => { this.list = null; });
    return this.list;
  }
  refreshUnread(): Promise<number> {
    if (!this.current() || this.writes.size) return Promise.resolve(-1);
    if (this.unread) return this.unread;
    const version = this.unreadVersion;
    this.unread = fetchNotificationsUnreadCount(this.controller.signal).then(count => {
      if (!this.current() || version !== this.unreadVersion || this.writes.size) return -1;
      this.authoritativeUnread = count;
      this.publishReads(); return count;
    }).catch(() => -1).finally(() => { this.unread = null; });
    return this.unread;
  }
  private async afterPendingUnread() {
    if (this.unread) await this.unread;
    return this.refreshUnread();
  }
  markRead(id?: string, audience?: NotificationAudience): Promise<number> {
    if (!this.current()) return Promise.resolve(-1);
    const key = id ?? 'all';
    const pending = this.writes.get(key); if (pending) return pending;
    if (id && (this.readIds.has(id) || this.baseItems.find(item => item.id === id)?.is_read)) {
      this.readErrors.delete(key); this.publishReads();
      return Promise.resolve(this.snapshot.unreadCount ?? -1);
    }
    const version = ++this.readSequence;
    const listBoundary = this.requestSequence;
    const targetIds = this.baseItems.map(item => item.id);
    const localTargets = new Set(id ? [] : listPlatformNotifications(audience, this.account).filter(item => item.id.startsWith('notify-')).map(item => item.id));
    this.readErrors.delete(key);
    this.unreadVersion += 1;
    if (!id) { this.pendingReadAll = true; this.bulkReadPages = new Set(); }
    const operation = Promise.resolve().then(() => {
      if (!this.current()) return;
      return id ? markServerNotificationRead(id, this.controller.signal) : markAllServerNotificationsRead(this.controller.signal);
    }).then(async () => {
      if (!this.current()) return -1;
      this.writes.delete(key);
      this.unreadVersion += 1;
      if (id) {
        const wasUnread = !this.readIds.has(id) && this.baseItems.some(item => item.id === id && !item.is_read);
        this.readIds.add(id);
        if (!this.snapshot.page) markPlatformNotificationRead(id, this.account);
        if (wasUnread && this.authoritativeUnread !== null) this.authoritativeUnread = Math.max(0, this.authoritativeUnread - 1);
      } else {
        this.allReadThrough = Math.max(this.allReadThrough, listBoundary);
        this.allReadVersion = Math.max(this.allReadVersion, version);
        this.readErrors.forEach((error, target) => { if (error.version <= version || error.id && targetIds.includes(error.id)) this.readErrors.delete(target); });
        this.pendingReadAll = false;
        targetIds.forEach(target => this.readIds.add(target));
        this.authoritativeUnread = 0;
        markPlatformNotificationIdsRead(localTargets, this.account);
      }
      const reconcilePages = id ? [] : [...(this.bulkReadPages ?? [])];
      if (!id) this.bulkReadPages = null;
      this.persistReads(); this.publishReads();
      // Only re-read pages fetched during the bulk write: they may contain an older server snapshot.
      if (reconcilePages.length) {
        if (this.list) await this.list;
        for (const page of reconcilePages) {
          if (!this.current()) return -1;
          await this.load(page);
        }
      }
      return this.afterPendingUnread();
    }).catch((error: unknown) => {
      if (!this.current()) return -1;
      this.writes.delete(key);
      if (!id) { this.pendingReadAll = false; this.bulkReadPages = null; }
      this.unreadVersion += 1;
      const superseded = id && (version <= this.allReadVersion || this.readIds.has(id) || this.baseItems.some(item => item.id === id && item.is_read));
      if (!superseded && !isUnauthorizedApiError(error)) this.readErrors.set(key, { id: id ?? null, version, audience, key: error instanceof ApiError && error.status === 403 ? 'notifications.read.forbidden' : 'notifications.read.failed' });
      this.persistReads(); this.publishReads();
      void this.afterPendingUnread();
      return -1;
    });
    this.writes.set(key, operation);
    this.publishReads();
    return operation;
  }

}
const requests = new Map<NotificationAccount, NotificationRequests>();
export function retainNotificationRequests(account: NotificationAccount) {
  let entry = requests.get(account);
  if (!entry) { entry = new NotificationRequests(account); requests.set(account, entry); emit(); }
  return { entry, release: entry.retain() };
}
export function currentNotificationRequests(account: NotificationAccount | null) {
  return account && isCurrentNotificationAccount(account) ? requests.get(account) : undefined;
}
