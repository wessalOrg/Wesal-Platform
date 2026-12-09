/** Consumer-owned, in-memory FIFO for one continuous authenticated session.
 * Identity is conversation + message ID, never text, timestamps or sender names.
 * Evicted IDs may be accepted again; callers must reconcile old events with REST.
 */
export function createMessageDeliveryLedger(capacity = 2048) {
  const seen = new Set<string>();
  return {
    accept(conversationId: unknown, messageId: unknown): "new" | "duplicate" | "unknown" {
      if (typeof conversationId !== "string" || typeof messageId !== "string" ||
          !conversationId.trim() || !messageId.trim()) return "unknown";
      const key = JSON.stringify([conversationId, messageId]);
      if (seen.has(key)) return "duplicate";
      seen.add(key);
      if (seen.size > capacity) seen.delete(seen.values().next().value!);
      return "new";
    },
    clear() { seen.clear(); },
    size: () => seen.size,
  };
}
