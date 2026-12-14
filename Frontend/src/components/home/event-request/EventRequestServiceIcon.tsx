import type { EventRequestServiceQuestionKey } from "@/types/event-request";

type EventRequestServiceIconProps = {
  serviceKey: EventRequestServiceQuestionKey;
};

export default function EventRequestServiceIcon({
  serviceKey,
}: EventRequestServiceIconProps) {
  const common = {
    viewBox: "0 0 24 24",
    className: "h-6 w-6",
    fill: "none" as const,
    "aria-hidden": true as const,
  };

  switch (serviceKey) {
    case "hall":
      return (
        <svg {...common}>
          <path
            d="M4 20V9l8-5 8 5v11H4Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M9 20v-7h6v7" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "decoration_gifts":
      return (
        <svg {...common}>
          <path
            d="M4 11h16v9H4v-9Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M3 7h18v4H3V7Z" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M12 7v13M12 7c-4.5.6-3.5-4.5-1.5-2.5L12 7Zm0 0c4.5.6 3.5-4.5 1.5-2.5L12 7Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "photography":
      return (
        <svg {...common}>
          <path
            d="M4 7h4l2-2.5h4L16 7h4v12H4V7Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="13" r="3.4" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    default:
      return null;
  }
}
