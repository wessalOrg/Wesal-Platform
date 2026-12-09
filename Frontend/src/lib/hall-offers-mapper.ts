import type { HallOffer } from "@/types/hall-offers";

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asId(value: unknown): string | null {
  const text = asText(value);
  return text || null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
    return Number(value);
  }
  return null;
}

export function mapHallOffer(payload: unknown): HallOffer | null {
  if (!payload || typeof payload !== "object") return null;
  const dto = payload as Record<string, unknown>;
  const id = asId(dto.id ?? dto.Id);
  const hallId = asId(dto.hallId ?? dto.HallId);
  const oldBookingPrice = asNumber(dto.oldBookingPrice ?? dto.OldBookingPrice);
  const offerPrice = asNumber(dto.offerPrice ?? dto.OfferPrice);
  const startsAt = asText(dto.startsAt ?? dto.StartsAt);
  const endsAt = asText(dto.endsAt ?? dto.EndsAt);
  if (!id || !hallId || oldBookingPrice == null || offerPrice == null || !startsAt || !endsAt) {
    return null;
  }
  return {
    id,
    hallId,
    hallName: asText(dto.hallName ?? dto.HallName),
    mainImageUrl: asText(dto.mainImageUrl ?? dto.MainImageUrl) || null,
    oldBookingPrice,
    offerPrice,
    startsAt,
    endsAt,
    stoppedAt: asText(dto.stoppedAt ?? dto.StoppedAt) || null,
  };
}
