import { periodSlotKey } from "@/lib/owner-acceptance-ui";
import { parseDateIso } from "@/lib/booking-date";
import type { HallBookingNotification } from "@/types/hall-notifications";

const slotsByHall = new Map<string, Set<string>>();

function publishOwnerPublishedSlots(hallId: string, keys: Set<string>) {
  const scoped = hallId.trim();
  if (!scoped) return;
  slotsByHall.set(scoped, keys);
}

function publishedSlotKeysFromItems(items: HallBookingNotification[]): Set<string> {
  const keys = new Set<string>();
  for (const item of items) {
    if (!item.isPublished && item.status !== "FullyBooked") continue;
    const date = parseDateIso(item.date);
    if (!date) continue;
    for (const period of item.periods) {
      const key = periodSlotKey(date, period);
      if (key) keys.add(key);
    }
  }
  return keys;
}

export function publishOwnerPublishedSlotsFromItems(
  hallId: string,
  items: HallBookingNotification[],
) {
  publishOwnerPublishedSlots(hallId, publishedSlotKeysFromItems(items));
}