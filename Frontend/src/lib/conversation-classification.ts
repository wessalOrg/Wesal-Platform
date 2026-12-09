import type { ConversationSummary } from "@/types/messages";

type RecognizedConversationKind = "HallBooking" | "AdminAccount" | "CustomerProvider";
type ConversationIdentity = Pick<ConversationSummary, "kind" | "otherParticipantId">;

/** Normalize the already-supported string/numeric API enum without inferring a kind. */
export function recognizedConversationKind(value: unknown): RecognizedConversationKind | null {
  const kind = typeof value === "string" ? value.trim().toLowerCase() : value;
  if (kind === "hallbooking" || kind === "0" || kind === 0) return "HallBooking";
  if (kind === "adminaccount" || kind === "1" || kind === 1) return "AdminAccount";
  if (kind === "customerprovider" || kind === "2" || kind === 2) return "CustomerProvider";
  return null;
}

/**
 * Counterparty classification only, never authorization. CustomerProvider is explicit;
 * HallBooking also represents legacy owner/admin threads, so retain its existing
 * reserved-identity fallback. Display names and hall count cannot establish identity.
 */
export function isAdministrationConversation(item: ConversationIdentity | null | undefined): boolean {
  if (!item) return false;
  const kind = recognizedConversationKind(item.kind);
  if (kind === "AdminAccount") return true;
  if (kind === "CustomerProvider") return false;
  return /^(admin|system)$/i.test(item.otherParticipantId?.trim() ?? "");
}
