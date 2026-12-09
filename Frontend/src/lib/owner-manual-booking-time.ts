/** Shared 12-hour labels and option builders for owner manual booking forms. */

export function hour12Label(hour24: number, lang: "ar" | "en"): string {
  const period = hour24 < 12 ? (lang === "ar" ? "ص" : "AM") : lang === "ar" ? "م" : "PM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:00 ${period}`;
}

export function buildOwnerBookingTimeOptions(lang: "ar" | "en") {
  return Array.from({ length: 24 }, (_, hour) => {
    const value = `${String(hour).padStart(2, "0")}:00`;
    return { value, label: hour12Label(hour, lang) };
  });
}

export function normalizeOwnerBookingTimeValue(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "14:00";
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  return `${String(hour).padStart(2, "0")}:00`;
}
