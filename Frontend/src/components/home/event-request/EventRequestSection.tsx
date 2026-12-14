"use client";

import EventRequestCard from "@/components/home/event-request/EventRequestCard";
import Reveal from "@/components/ui/Reveal";

/**
 * Full-width landing placement for the Event Request card (Task 1).
 * Visibility for seekers vs guests remains intentionally open — the section
 * currently renders for all visitors until product rules are confirmed.
 */
export default function EventRequestSection() {
  return (
    <section
      id="event-request"
      className="event-request-section relative scroll-mt-20 py-12 sm:py-16"
      aria-labelledby="event-request-heading"
      data-testid="event-request-section"
    >
      <Reveal>
        <div className="container-wesal">
          <div className="mx-auto max-w-[68rem]">
            <EventRequestCard />
          </div>
        </div>
      </Reveal>
    </section>
  );
}
