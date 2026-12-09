import type { ConversationSummary } from "@/types/messages";
import { isAdministrationConversation, recognizedConversationKind } from "@/lib/conversation-classification";

/**
 * True for the professional ↔ Wesal admin account thread.
 * Explicit kind wins; only hall-less legacy administration identities can fall back
 * to this tab. Display names are presentation data, never administration metadata.
 */
export function isAdminAccountConversation(item: ConversationSummary | null | undefined): boolean {
  if (!item) return false;
  if (recognizedConversationKind(item.kind) === "AdminAccount") return true;
  // Hall-scoped owner↔admin threads are not AdminAccount; ignore those here.
  if ((item.hallId ?? "").trim()) return false;
  return isAdministrationConversation(item);
}
