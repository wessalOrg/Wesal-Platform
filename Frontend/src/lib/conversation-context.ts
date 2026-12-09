import { isCurrentAuthenticatedAccount, subscribeAuthenticatedAccount, type AuthenticatedAccount } from "@/lib/authenticated-account";
import type { ContentInquiryTarget } from "@/types/messages";

type Selection = { account: AuthenticatedAccount; conversationId: string; target: ContentInquiryTarget };
let selection: Selection | null = null;
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;
const emit = () => listeners.forEach(listener => listener());
export const readConversationContext = () => selection;
export const serverConversationContext = () => null;
export function subscribeConversationContext(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function clearConversationContext(account: AuthenticatedAccount | null) {
  if (!selection || selection.account !== account) return;
  selection = null;
  unsubscribe?.(); unsubscribe = null;
  emit();
}
export function setConversationContext(account: AuthenticatedAccount, conversationId: string, target: ContentInquiryTarget) {
  if (!isCurrentAuthenticatedAccount(account) || !conversationId || !target.id.trim()) return;
  if (selection) clearConversationContext(selection.account);
  selection = { account, conversationId, target: { ...target, id: target.id.trim() } };
  unsubscribe = subscribeAuthenticatedAccount(() => {
    if (!isCurrentAuthenticatedAccount(account)) clearConversationContext(account);
  });
  emit();
}
export function leaveConversationContext(account: AuthenticatedAccount | null, conversationId: string | null) {
  if (selection?.account === account && selection.conversationId !== conversationId) clearConversationContext(account);
}
