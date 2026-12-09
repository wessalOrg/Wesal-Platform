import { Suspense } from "react";
import type { Metadata } from "next";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import HallsCatalogView from "@/components/halls/HallsCatalogView";
import { translate } from "@/i18n";

export const metadata: Metadata = {
  title: translate("meta.hallsTitle", "ar"),
  description: translate("meta.hallsDescription", "ar"),
};

export default function HallsPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-[70svh] bg-[var(--wesal-cream)]">
        <Suspense
          fallback={
            <div
              className="container-wesal py-6"
              aria-busy="true"
              data-testid="halls-page-suspense"
            >
              <p className="text-sm text-[var(--wesal-muted)]">
                {translate("halls.catalog.loading", "ar")}
              </p>
              {/* Reserve catalog-like space so Footer does not jump on hydrate (CLS). */}
              <div className="mt-4 min-h-[48rem] sm:min-h-[44rem] lg:min-h-[50rem]" />
            </div>
          }
        >
          <HallsCatalogView />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
