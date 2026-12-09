"use client";

import dynamic from "next/dynamic";

const NotificationToastHost = dynamic(
  () => import("@/components/notifications/NotificationToastHost"),
  { ssr: false },
);
const PwaInstallBanner = dynamic(() => import("@/components/pwa/PwaInstallBanner"), {
  ssr: false,
});

/** Non-critical shell chrome deferred from the initial server layout payload. */
export default function DeferredAppChrome() {
  return (
    <>
      <NotificationToastHost />
      <PwaInstallBanner />
    </>
  );
}
