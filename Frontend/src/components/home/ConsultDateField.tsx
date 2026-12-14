"use client";

import { useEffect, useId, useRef, useState } from "react";
import AnchoredPanel from "@/components/ui/AnchoredPanel";
import { useUiLang } from "@/components/layout/LanguageProvider";
import { useT } from "@/i18n";

type ConsultDateFieldProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Overrides default consult trigger chrome (e.g. hallFieldClassName). */
  triggerClassName?: string;
  testId?: string;
  /** Optional placeholder when no date is selected. */
  placeholder?: string;
  /** Inclusive local ISO date (`YYYY-MM-DD`). Days before this are not selectable. */
  minDate?: string;
  /** Optional display formatter for the selected calendar day (local, no TZ shift). */
  formatValue?: (date: Date) => string;
  /** Accessible name when a visible label is associated externally. */
  "aria-label"?: string;
  "aria-describedby"?: string;
  id?: string;
  onBlur?: () => void;
};

function parseIso(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function toIso(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function ConsultDateField({
  value,
  onChange,
  disabled = false,
  triggerClassName,
  testId,
  placeholder,
  minDate,
  formatValue,
  id,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  onBlur,
}: ConsultDateFieldProps) {
  const t = useT();
  const lang = useUiLang();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const selected = parseIso(value);
  const min = minDate ? parseIso(minDate) : null;
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => selected ?? new Date());

  const locale = lang === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(cursor);

  useEffect(() => {
    if (!open) return;

    function onPointer(event: MouseEvent) {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const firstWeekday = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(new Date(2024, 0, 7 + index)),
  );

  function isBeforeMin(date: Date) {
    if (!min) return false;
    return (
      date.getFullYear() < min.getFullYear() ||
      (date.getFullYear() === min.getFullYear() && date.getMonth() < min.getMonth()) ||
      (date.getFullYear() === min.getFullYear() &&
        date.getMonth() === min.getMonth() &&
        date.getDate() < min.getDate())
    );
  }

  function pick(day: number) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth(), day);
    if (isBeforeMin(next)) return;
    onChange(toIso(next));
    setOpen(false);
  }

  const shown = selected
    ? formatValue
      ? formatValue(selected)
      : `${String(selected.getDate()).padStart(2, "0")} / ${String(selected.getMonth() + 1).padStart(2, "0")} / ${selected.getFullYear()}`
    : (placeholder ?? t("home.consult.datePlaceholder"));

  return (
    <div className="consult-date" ref={rootRef}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={
          triggerClassName
            ? `${triggerClassName} consult-date-trigger`
            : "consult-input consult-date-trigger"
        }
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        disabled={disabled}
        data-testid={testId}
        onBlur={onBlur}
        onClick={() => {
          if (disabled) return;
          setCursor(selected ?? min ?? new Date());
          setOpen((current) => {
            const next = !current;
            if (next) {
              // Keep room for the panel: center the field, then auto-flip up/down.
              requestAnimationFrame(() => {
                triggerRef.current?.scrollIntoView({
                  block: "center",
                  inline: "nearest",
                  behavior: "smooth",
                });
              });
            }
            return next;
          });
        }}
      >
        <span dir="ltr" className={selected ? "consult-date-value" : "consult-date-placeholder"}>
          {shown}
        </span>
      </button>
      <AnchoredPanel
        open={open && !disabled}
        anchorRef={triggerRef}
        panelRef={panelRef}
        options={{
          width: 300,
          estimateHeight: 360,
          placement: "auto",
          preferUp: true,
        }}
        id={panelId}
        className="consult-date-panel"
        dir="ltr"
      >
        <div className="consult-date-head">
          <button
            type="button"
            className="consult-date-nav"
            aria-label={t("home.consult.datePrev")}
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          >
            ‹
          </button>
          <p className="consult-date-month">{monthLabel}</p>
          <button
            type="button"
            className="consult-date-nav"
            aria-label={t("home.consult.dateNext")}
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          >
            ›
          </button>
        </div>
        <div className="consult-date-grid">
          {weekdays.map((label, index) => (
            <span key={`${label}-${index}`} className="consult-date-weekday">
              {label}
            </span>
          ))}
          {cells.map((day, index) => {
            if (!day) return <span key={`empty-${index}`} />;
            const date = new Date(cursor.getFullYear(), cursor.getMonth(), day);
            const isSelected = selected ? sameDay(date, selected) : false;
            const isToday = sameDay(date, new Date());
            const disabledDay = isBeforeMin(date);
            return (
              <button
                key={day}
                type="button"
                disabled={disabledDay}
                className={[
                  "consult-date-day",
                  isSelected ? "is-selected" : "",
                  isToday ? "is-today" : "",
                  disabledDay ? "is-disabled" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => pick(day)}
              >
                {day}
              </button>
            );
          })}
        </div>
        <div className="consult-date-actions">
          <button
            type="button"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            {t("home.consult.dateClear")}
          </button>
          <button
            type="button"
            disabled={isBeforeMin(new Date())}
            onClick={() => {
              const today = new Date();
              if (isBeforeMin(today)) return;
              setCursor(today);
              onChange(toIso(today));
              setOpen(false);
            }}
          >
            {t("home.consult.dateToday")}
          </button>
        </div>
      </AnchoredPanel>
    </div>
  );
}
