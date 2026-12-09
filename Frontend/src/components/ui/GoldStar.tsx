"use client";

import { useT } from "@/i18n";

export function GoldStar({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="wesal-gold-star"
    >
      <path
        d="M12 3.6l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.9 7.2 18.5l.9-5.4L4.2 9.3l5.4-.8L12 3.6Z"
        fill="var(--wesal-gold)"
        stroke="var(--wesal-gold-soft)"
        strokeWidth="0.6"
      />
    </svg>
  );
}

export function GoldStars({
  rating,
  size = 14,
}: {
  rating: number;
  size?: number;
}) {
  const t = useT();
  return (
    <span
      className="inline-flex items-center gap-1"
      aria-label={t("halls.details.ratingAria", { rating: Number(rating).toFixed(1) })}
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <GoldStar key={index} size={size} />
      ))}
    </span>
  );
}
