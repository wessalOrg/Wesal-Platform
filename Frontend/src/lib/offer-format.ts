import { apiOrigin } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/hall-media-url";

/** Format a money amount for offer cards (locale digits, no forced currency symbol). */
export function formatOfferAmount(
  value: number | null | undefined,
  locale: string = "ar-EG-u-nu-latn",
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value);
}

/** Format offer date range for display. */
export function formatOfferDateRange(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  locale: string = "ar-EG-u-nu-latn",
): string {
  const start = formatOfferDate(startsAt, locale);
  const end = formatOfferDate(endsAt, locale);
  if (!start && !end) return "";
  if (!start) return end;
  if (!end) return start;
  return `${start} – ${end}`;
}

export function formatOfferDate(
  value: string | null | undefined,
  locale: string = "ar-EG-u-nu-latn",
): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Resolve offer / discover media URLs.
 * Backend may return `/uploads/...` or `/api/v1/offers/.../images/...`.
 */
export function resolveOfferMediaUrl(url: string | null | undefined): string {
  const value = url?.trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value) || value.startsWith("blob:")) {
    return resolveMediaUrl(value);
  }
  if (value.startsWith("/api/") || value.startsWith("/uploads/")) {
    return `${apiOrigin()}${value}`;
  }
  return resolveMediaUrl(value);
}
