"use client";

import EventRequestTypeIcon from "@/components/home/event-request/EventRequestTypeIcon";
import type { EventRequestEventType } from "@/types/event-request";

type EventRequestTypePickerProps = {
  types: EventRequestEventType[];
  value: string | null;
  onChange: (eventTypeId: string) => void;
  onBlur?: () => void;
  errorId?: string;
  invalid?: boolean;
  required?: boolean;
};

export default function EventRequestTypePicker({
  types,
  value,
  onChange,
  onBlur,
  errorId,
  invalid = false,
  required = true,
}: EventRequestTypePickerProps) {
  return (
    <div
      className="event-request-type-grid"
      role="radiogroup"
      aria-labelledby="event-request-type-label"
      aria-invalid={invalid || undefined}
      aria-required={required || undefined}
      aria-describedby={errorId}
      data-testid="event-request-type-grid"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onBlur?.();
        }
      }}
      onKeyDown={(event) => {
        if (types.length === 0) return;
        const currentIndex = Math.max(
          0,
          types.findIndex((type) => type.id === value),
        );
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          const next = types[(currentIndex + 1) % types.length];
          onChange(next.id);
        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          const next = types[(currentIndex - 1 + types.length) % types.length];
          onChange(next.id);
        }
      }}
    >
      {types.map((type) => {
        const selected = value === type.id;
        return (
          <button
            key={type.id}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!value && type.id === types[0]?.id) ? 0 : -1}
            data-testid={`event-request-type-${type.id}`}
            className={`event-request-type-card${selected ? " is-selected" : ""}`}
            onClick={() => onChange(type.id)}
          >
            <span className="event-request-type-icon" aria-hidden="true">
              <EventRequestTypeIcon iconKey={type.iconKey} />
            </span>
            <span className="event-request-type-label">{type.label}</span>
            {selected ? (
              <span className="event-request-type-check" aria-hidden="true">
                ✓
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
