import type { ReactNode } from "react";

export function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h3 className="acr-card-title">
      <span className="acr-card-title-icon" aria-hidden="true">
        {icon}
      </span>
      {children}
    </h3>
  );
}