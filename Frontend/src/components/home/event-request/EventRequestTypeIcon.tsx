import type { EventRequestIconKey } from "@/types/event-request";

const ICON_COLOR: Record<EventRequestIconKey, string> = {
  graduation: "var(--wesal-maroon-dark)",
  wedding: "#c9a227",
  newborn: "#2f8eb8",
  workshop: "#6fa86a",
  important: "#c9a227",
  youth: "#8a6bb0",
};

type EventRequestTypeIconProps = {
  iconKey: EventRequestIconKey;
};

export default function EventRequestTypeIcon({
  iconKey,
}: EventRequestTypeIconProps) {
  const color = ICON_COLOR[iconKey];
  const common = {
    viewBox: "0 0 24 24",
    className: "h-6 w-6",
    fill: "none" as const,
    "aria-hidden": true as const,
  };

  switch (iconKey) {
    case "graduation":
      return (
        <svg {...common} style={{ color }}>
          <path
            d="M3.5 10.5 12 6l8.5 4.5L12 15 3.5 10.5Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M7 12.2v4c0 .5 1.2 2 5 2s5-1.5 5-2v-4"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path d="M20.5 10.5V16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "wedding":
      return (
        <svg {...common} style={{ color }}>
          <path
            d="M12 19.2 5.6 13a3.6 3.6 0 0 1 5.1-5.1L12 8.3l1.3-1.4a3.6 3.6 0 0 1 5.1 5.1L12 19.2Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "newborn":
      return (
        <svg {...common} style={{ color }}>
          <circle cx="12" cy="9" r="3.2" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M6.5 18.5c1.2-2.6 3.1-3.9 5.5-3.9s4.3 1.3 5.5 3.9"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M9.2 8.6h.01M14.8 8.6h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case "workshop":
      return (
        <svg {...common} style={{ color }}>
          <path d="M5 18h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M7 18 9.5 7h5L17 18" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M10 11h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "important":
      return (
        <svg {...common} style={{ color }}>
          <path
            d="m12 3.8 2.2 4.5 5 .7-3.6 3.5.9 4.9L12 15.6 7.5 17.4l.9-4.9L4.8 9l5-.7L12 3.8Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "youth":
      return (
        <svg {...common} style={{ color }}>
          <circle cx="8.2" cy="9" r="2.1" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="15.8" cy="9" r="2.1" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="12" cy="8.2" r="2.3" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M4.8 18c.7-2.2 2.2-3.4 4-3.4.8 0 1.5.2 2.1.6M19.2 18c-.7-2.2-2.2-3.4-4-3.4-.8 0-1.5.2-2.1.6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M8.5 18c.8-2.1 2-3.2 3.5-3.2S14.7 15.9 15.5 18"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
    default:
      return null;
  }
}
