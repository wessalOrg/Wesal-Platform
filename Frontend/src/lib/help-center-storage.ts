import {
  HELP_CENTER_CHANGE_EVENT,
  HELP_CENTER_STORAGE_KEY,
  type HelpCenterStore,
  type HelpTicket,
} from "@/types/help-center";
import {
  isCurrentAuthenticatedAccount,
  readAuthenticatedAccount,
  subscribeAuthenticatedAccount,
  type AuthenticatedAccount,
} from "@/lib/authenticated-account";
import {
  fetchAllHelpTickets,
  fetchMyHelpTickets,
  hasHelpTicketsSession,
} from "@/services/help-tickets";

const HYDRATION_TTL_MS = 30_000;
let hydratedScope = "";
let hydratedAt = 0;
let hydrationInflight: Promise<void> | null = null;
let owner: AuthenticatedAccount | null = null;

function emptyStore(): HelpCenterStore {
  return { version: 1, tickets: [] };
}

function storageKey(account: AuthenticatedAccount | null): string {
  return account
    ? `${HELP_CENTER_STORAGE_KEY}:user:${encodeURIComponent(account.userId)}`
    : `${HELP_CENTER_STORAGE_KEY}:guest`;
}

/** Removes the legacy shared key so account B cannot read account A tickets. */
function purgeLegacyUnscopedKey() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(HELP_CENTER_STORAGE_KEY);
  } catch {
    /* private mode / quota */
  }
}

function resetHydrationMemory() {
  hydratedScope = "";
  hydratedAt = 0;
  hydrationInflight = null;
  snapshotRaw = undefined;
  snapshotTickets = EMPTY_TICKETS;
}

function synchronizeOwner(): AuthenticatedAccount | null {
  const account = readAuthenticatedAccount();
  if (account !== owner) {
    owner = account;
    resetHydrationMemory();
    purgeLegacyUnscopedKey();
    // Guest must not keep a prior account's cached tickets under the guest key.
    if (!account && typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey(null));
      } catch {
        /* private mode / quota */
      }
    }
  }
  return account;
}

function notify() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(HELP_CENTER_CHANGE_EVENT));
}

function readStoreForAccount(account: AuthenticatedAccount | null): HelpCenterStore {
  if (typeof window === "undefined") return emptyStore();
  try {
    const raw = window.localStorage.getItem(storageKey(account));
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<HelpCenterStore>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.tickets)) {
      return emptyStore();
    }
    return {
      version: 1,
      tickets: parsed.tickets.filter(isHelpTicket).map((ticket) => ({
        ...ticket,
        adminUnread: ticket.adminUnread === true,
      })),
    };
  } catch {
    return emptyStore();
  }
}

export function readHelpCenterStore(): HelpCenterStore {
  if (typeof window === "undefined") return emptyStore();
  return readStoreForAccount(synchronizeOwner());
}

function isHelpTicket(value: unknown): value is HelpTicket {
  if (!value || typeof value !== "object") return false;
  const ticket = value as Partial<HelpTicket>;
  return (
    typeof ticket.id === "string" &&
    typeof ticket.userId === "string" &&
    typeof ticket.userName === "string" &&
    typeof ticket.question === "string" &&
    typeof ticket.createdAt === "string" &&
    (ticket.status === "open" || ticket.status === "replied") &&
    (ticket.reply === null || typeof ticket.reply === "string") &&
    (ticket.repliedAt === null || typeof ticket.repliedAt === "string") &&
    typeof ticket.userUnread === "boolean"
  );
}

function writeHelpCenterStore(
  store: HelpCenterStore,
  account: AuthenticatedAccount | null = synchronizeOwner(),
) {
  if (typeof window === "undefined") return;
  try {
    purgeLegacyUnscopedKey();
    window.localStorage.setItem(storageKey(account), JSON.stringify(store));
    if (rawSnapshotAccountMatches(account)) {
      snapshotRaw = JSON.stringify(store);
      snapshotTickets = [...store.tickets].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    }
    notify();
  } catch {
    /* private mode / quota */
  }
}

function rawSnapshotAccountMatches(account: AuthenticatedAccount | null): boolean {
  return account === owner || (!account && !owner);
}

/** Replaces the cached tickets with a server snapshot (server is authoritative in live mode). */
export function replaceHelpTickets(tickets: HelpTicket[]) {
  const account = synchronizeOwner();
  writeHelpCenterStore({ version: 1, tickets }, account);
}

/** Inserts or updates one ticket in the cache, e.g. after filing or answering it. */
export function upsertHelpTicket(ticket: HelpTicket) {
  const account = synchronizeOwner();
  const store = readStoreForAccount(account);
  const index = store.tickets.findIndex((item) => item.id === ticket.id);
  const tickets = [...store.tickets];
  if (index >= 0) tickets[index] = ticket;
  else tickets.unshift(ticket);
  writeHelpCenterStore({ version: 1, tickets }, account);
}

/**
 * Pulls tickets from the server so the Help Center survives a new device/browser. `mine`
 * loads the signed-in user's tickets; `all` loads the Admin queue. Demo/stub sessions and
 * offline failures keep the local cache. Throttled to avoid a fetch burst.
 */
export async function hydrateHelpTicketsFromServer(scope: "mine" | "all" = "mine"): Promise<void> {
  if (typeof window === "undefined") return;
  const account = synchronizeOwner();
  if (!account || !hasHelpTicketsSession()) return;
  if (hydrationInflight) return hydrationInflight;
  if (hydratedScope === scope && Date.now() - hydratedAt < HYDRATION_TTL_MS) return;

  const requestedAccount = account;
  hydrationInflight = (async () => {
    try {
      const tickets = scope === "all" ? await fetchAllHelpTickets() : await fetchMyHelpTickets();
      if (!isCurrentAuthenticatedAccount(requestedAccount)) return;
      replaceHelpTickets(tickets);
    } catch {
      // Offline / transient failure: keep the cached tickets.
    } finally {
      if (isCurrentAuthenticatedAccount(requestedAccount)) {
        hydratedScope = scope;
        hydratedAt = Date.now();
      }
      hydrationInflight = null;
    }
  })();

  return hydrationInflight;
}

export function listHelpTickets(): HelpTicket[] {
  return [...readHelpCenterStore().tickets].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

const EMPTY_TICKETS: HelpTicket[] = [];
let snapshotRaw: string | null | undefined;
let snapshotTickets: HelpTicket[] = EMPTY_TICKETS;

/**
 * Referentially stable ticket list for `useSyncExternalStore`: the array is only
 * rebuilt when the persisted payload actually changes, so React can bail out.
 */
export function getHelpTicketsSnapshot(): HelpTicket[] {
  if (typeof window === "undefined") return EMPTY_TICKETS;
  const account = synchronizeOwner();
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey(account));
  } catch {
    raw = null;
  }
  if (raw !== snapshotRaw) {
    snapshotRaw = raw;
    snapshotTickets = listHelpTickets();
  }
  return snapshotTickets;
}

export function getHelpTicketsServerSnapshot(): HelpTicket[] {
  return EMPTY_TICKETS;
}

export function getHelpTicket(id: string): HelpTicket | null {
  return readHelpCenterStore().tickets.find((ticket) => ticket.id === id) ?? null;
}

export function createHelpTicket(input: {
  userId: string;
  userName: string;
  question: string;
}): HelpTicket {
  const account = synchronizeOwner();
  const ticket: HelpTicket = {
    id: `hc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    userId: input.userId,
    userName: input.userName.trim() || "مستخدم",
    question: input.question.trim(),
    createdAt: new Date().toISOString(),
    status: "open",
    reply: null,
    repliedAt: null,
    userUnread: false,
    adminUnread: true,
  };
  const store = readStoreForAccount(account);
  writeHelpCenterStore({ version: 1, tickets: [ticket, ...store.tickets] }, account);
  return ticket;
}

export function replyToHelpTicket(id: string, reply: string): HelpTicket | null {
  const account = synchronizeOwner();
  const store = readStoreForAccount(account);
  const index = store.tickets.findIndex((ticket) => ticket.id === id);
  if (index < 0) return null;
  const current = store.tickets[index];
  const updated: HelpTicket = {
    ...current,
    status: "replied",
    reply: reply.trim(),
    repliedAt: new Date().toISOString(),
    userUnread: true,
    adminUnread: false,
  };
  const tickets = [...store.tickets];
  tickets[index] = updated;
  writeHelpCenterStore({ version: 1, tickets }, account);
  return updated;
}

export function markHelpTicketRead(id: string): void {
  const account = synchronizeOwner();
  const store = readStoreForAccount(account);
  const index = store.tickets.findIndex((ticket) => ticket.id === id);
  if (index < 0) return;
  const current = store.tickets[index];
  if (!current.userUnread) return;
  const tickets = [...store.tickets];
  tickets[index] = { ...current, userUnread: false };
  writeHelpCenterStore({ version: 1, tickets }, account);
}

/** Marks every question in the asker's conversation read for the Admin team. */
export function markHelpConversationRead(userId: string): void {
  const account = synchronizeOwner();
  const store = readStoreForAccount(account);
  let changed = false;
  const tickets = store.tickets.map((ticket) => {
    if (ticket.userId !== userId || !ticket.adminUnread) return ticket;
    changed = true;
    return { ...ticket, adminUnread: false };
  });
  if (changed) writeHelpCenterStore({ version: 1, tickets }, account);
}

/** Clears account-scoped + legacy help-center cache (logout / account switch safety). */
export function clearHelpCenterAccountCache(): void {
  if (typeof window === "undefined") return;
  const account = synchronizeOwner();
  try {
    window.localStorage.removeItem(storageKey(account));
    window.localStorage.removeItem(storageKey(null));
  } catch {
    /* private mode / quota */
  }
  purgeLegacyUnscopedKey();
  resetHydrationMemory();
  notify();
}

export function subscribeHelpCenter(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  synchronizeOwner();
  const onStorage = (event: StorageEvent) => {
    const key = event.key;
    if (
      key === null ||
      key === HELP_CENTER_STORAGE_KEY ||
      key.startsWith(`${HELP_CENTER_STORAGE_KEY}:`)
    ) {
      listener();
    }
  };
  const onAccount = () => {
    synchronizeOwner();
    listener();
  };
  window.addEventListener(HELP_CENTER_CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  const unsubscribeAccount = subscribeAuthenticatedAccount(onAccount);
  return () => {
    window.removeEventListener(HELP_CENTER_CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
    unsubscribeAccount();
  };
}
