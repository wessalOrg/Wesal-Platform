import { parseDateIso } from "@/lib/booking-date";
import { parseDepositAmount } from "@/lib/booking-deposits";
import { slotStartsBetween } from "@/lib/hourly-slots";

export type OwnerManualBookingFormFields = {
  hallId: string;
  customerName: string;
  phone: string;
  date: string;
  timeFrom: string;
  timeTo: string;
  ranges: Array<{ start: string; end: string }> | null;
  guests: string;
  totalAmount: string;
  depositAmount: string;
};

export type OwnerManualBookingFieldKey = keyof OwnerManualBookingFormFields;

/**
 * Required-field checks for the owner external/manual booking modal.
 * Returns i18n message keys keyed by field; empty object means valid.
 */
export function getOwnerManualBookingFieldErrors(
  form: OwnerManualBookingFormFields,
  t: (key: string) => string,
): Partial<Record<OwnerManualBookingFieldKey, string>> {
  const next: Partial<Record<OwnerManualBookingFieldKey, string>> = {};
  if (!form.hallId.trim()) next.hallId = t("owner.calendar.add.errors.hall");
  if (!form.customerName.trim()) next.customerName = t("owner.calendar.add.errors.customer");
  if (!form.phone.trim()) next.phone = t("owner.calendar.add.errors.phone");
  if (!parseDateIso(form.date)) next.date = t("owner.calendar.add.errors.date");
  if (!form.timeFrom.trim()) next.timeFrom = t("owner.calendar.add.errors.timeFrom");
  if (!form.timeTo.trim()) next.timeTo = t("owner.calendar.add.errors.timeTo");
  return next;
}

/** Domain/range checks after required fields pass (slots, amounts, guests). */
export function isOwnerManualBookingInputInvalid(form: OwnerManualBookingFormFields): boolean {
  const ranges = form.ranges ?? [{ start: form.timeFrom, end: form.timeTo }];
  const slotStarts = [
    ...new Set(
      ranges
        .flatMap(({ start, end }) => slotStartsBetween(start, end))
        .map((time) => `${time}:00`),
    ),
  ].sort();
  const totalAmount = parseDepositAmount(form.totalAmount);
  const amountReceived = parseDepositAmount(form.depositAmount);
  const guests = form.guests.trim() ? Number(form.guests) : null;

  return (
    !slotStarts.length ||
    ranges.some(({ start, end }) => end <= start) ||
    (form.totalAmount.trim() !== "" && totalAmount == null) ||
    (form.depositAmount.trim() !== "" && amountReceived == null) ||
    (guests != null && (!Number.isInteger(guests) || guests < 1))
  );
}
