"use client";

import { useSyncExternalStore } from "react";
import { readAuthenticatedAccount, serverAuthenticatedAccount, subscribeAuthenticatedAccount } from "@/lib/authenticated-account";
import { readConversationContext, serverConversationContext, subscribeConversationContext } from "@/lib/conversation-context";
import { findThreadContextCard } from "@/lib/conversation-mapper";
import type { ThreadMessage } from "@/types/messages";

/** Same current inquiry in every messaging surface; history remains untouched. */
export function useConversationContext(conversationId: string | null | undefined, messages: ThreadMessage[] | undefined) {
  const account = useSyncExternalStore(subscribeAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount);
  const selected = useSyncExternalStore(subscribeConversationContext, readConversationContext, serverConversationContext);
  const target = account && selected?.account === account && selected.conversationId === conversationId ? selected.target : null;
  return findThreadContextCard(messages, target);
}
