import { t } from "@/i18n";
import { conversationPreviewTitle } from "@/lib/conversation-display";
import type { UiLang } from "@/lib/language";
import { conversationTimeValue } from "@/lib/conversation-mapper";
import type { ConversationSummary } from "@/types/messages";
import { isAdministrationConversation } from "@/lib/conversation-classification";

function hallKey(item: ConversationSummary): string {
  return (item.hallId ?? "").trim().toLowerCase();
}

/**
 * True when this inbox row is the owner ↔ Admin thread, not a seeker chat.
 * A booker's deposit receipt, or the same seeker writing about more than one hall,
 * must keep that seeker's own name.
 */
export function isOwnerAdminConversation(
  item: ConversationSummary,
): boolean {
  return isAdministrationConversation(item);
}

/**
 * Title shown to a hall owner for a conversation. Messages from the platform admins
 * always appear under the administration's name, never under the individual admin's.
 */
export function ownerConversationTitle(
  item: ConversationSummary,
  lang: UiLang,
): string {
  if (isOwnerAdminConversation(item)) return t("owner.messages.admin");
  return conversationPreviewTitle(item, lang);
}

function oldestInPool(pool: ConversationSummary[]): ConversationSummary | null {
  if (!pool.length) return null;
  return [...pool].sort((left, right) => {
    const byCreated =
      conversationTimeValue(left.createdAt) - conversationTimeValue(right.createdAt);
    if (byCreated !== 0) return byCreated;
    return left.conversationId.localeCompare(right.conversationId);
  })[0] ?? null;
}

/**
 * Same hall-scoped owner ↔ admin thread Edit 4 opens from the payment notice.
 * Never falls back to a seeker inbox row.
 */
export function pickOwnerAdminConversation(
  items: ConversationSummary[],
  hallId?: string | null,
): ConversationSummary | null {
  const needle = hallId?.trim().toLowerCase() || "";
  const adminItems = items.filter((item) => isOwnerAdminConversation(item));

  if (needle) {
    const adminForHall = adminItems.filter((item) => hallKey(item) === needle);
    if (adminForHall.length) return oldestInPool(adminForHall);

    const unscopedAdmin = adminItems.filter((item) => !hallKey(item));
    if (unscopedAdmin.length) return oldestInPool(unscopedAdmin);

    return null;
  }

  return oldestInPool(adminItems);
}
