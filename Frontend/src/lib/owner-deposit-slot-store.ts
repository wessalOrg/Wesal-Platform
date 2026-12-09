import { depositSlotKeysFromItems } from "@/lib/owner-acceptance-ui";
import type { HallBookingNotification } from "@/types/hall-notifications";

const slotsByHall = new Map<string, Set<string>>();

function publishOwnerDepositSlots(hallId: string, keys: Set<string>) {
  const scoped = hallId.trim();
  if (!scoped) return;
  slotsByHall.set(scoped, keys);
}

export function publishOwnerDepositSlotsFromItems(
  hallId: string,
  items: HallBookingNotification[],
) {
  publishOwnerDepositSlots(hallId, depositSlotKeysFromItems(items));
}