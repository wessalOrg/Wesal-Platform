"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAccountAccess } from "@/hooks/useAccountAccess";
import {
  isCurrentAuthenticatedAccount,
  readAuthenticatedAccount,
  serverAuthenticatedAccount,
  subscribeAuthenticatedAccount,
  type AuthenticatedAccount,
} from "@/lib/authenticated-account";
import { fetchPublicProfessionalProfile } from "@/services/professional-profile";
import { isSameUserId } from "@/lib/current-user";
import { isOwnerAdminConversation } from "@/lib/owner-admin-conversation";
import type { ConversationSummary } from "@/types/messages";
import type { ProfessionalPublicRole } from "@/types/professional-profile";

// The list and thread share one public-profile lookup per peer and login session.
const requests = new WeakMap<AuthenticatedAccount, Map<string, Promise<ProfessionalPublicRole | null>>>();

function loadRole(account: AuthenticatedAccount, userId: string) {
  let cache = requests.get(account);
  if (!cache) {
    cache = new Map();
    requests.set(account, cache);
  }
  let request = cache.get(userId);
  if (!request) {
    request = isCurrentAuthenticatedAccount(account)
      ? fetchPublicProfessionalProfile(userId)
        .then(profile => isSameUserId(profile.userId, userId) ? profile.role : null)
        .catch(() => null)
      : Promise.resolve(null);
    cache.set(userId, request);
  }
  return request;
}

/** Look up only the selected provider, never every inbox row. */
export function useConversationPeerRole(conversation: ConversationSummary | null) {
  const { isProfessional } = useAccountAccess();
  const account = useSyncExternalStore(subscribeAuthenticatedAccount, readAuthenticatedAccount, serverAuthenticatedAccount);
  const userId = !isProfessional && conversation?.kind === "CustomerProvider" && !isOwnerAdminConversation(conversation)
    ? conversation.otherParticipantId.trim() : null;
  const request = useMemo(() => ({ account, userId }), [account, userId]);
  const [result, setResult] = useState<{ request: typeof request; role: ProfessionalPublicRole | null } | null>(null);

  useEffect(() => {
    if (!request.account || !request.userId) return;
    let active = true;
    void loadRole(request.account, request.userId).then(role => {
      if (active && isCurrentAuthenticatedAccount(request.account)) setResult({ request, role });
    });
    return () => { active = false; };
  }, [request]);

  return result?.request === request ? result.role : null;
}
