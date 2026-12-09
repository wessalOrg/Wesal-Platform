import { BUBBLE_GAP_PX, type Rect } from "@/lib/bubble-placement";

export const PANEL_MIN_WIDTH_PX = 280;
export const PANEL_MIN_HEIGHT_PX = 320;
export const PANEL_EDGE_GAP_PX = 12;
export const PANEL_SIZE_STORAGE_KEY = "wesal_ai_panel_size";
const CRITICAL_UI_SELECTOR = "header.wesal-navbar, [data-wesal-critical]";

export type PanelMotion = "closed" | "in" | "open" | "out";
export type PanelSize = { width: number; height: number };

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function readStoredPanelSize(): PanelSize | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PANEL_SIZE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PanelSize>;
    if (
      typeof parsed.width !== "number" ||
      typeof parsed.height !== "number" ||
      !Number.isFinite(parsed.width) ||
      !Number.isFinite(parsed.height)
    ) {
      return null;
    }
    return {
      width: clamp(parsed.width, PANEL_MIN_WIDTH_PX, 1200),
      height: clamp(parsed.height, PANEL_MIN_HEIGHT_PX, 1200),
    };
  } catch {
    return null;
  }
}

export function storePanelSize(size: PanelSize): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PANEL_SIZE_STORAGE_KEY, JSON.stringify(size));
  } catch {
    /* ignore quota / private mode */
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Devices that have asked us not to animate, or that will not finish a compositor
 * animation honestly. Opening and closing still work; they just snap.
 */
export function canPlayPanelMotion(): boolean {
  if (typeof window === "undefined") return false;
  if (prefersReducedMotion()) return false;

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return false;
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 1) return false;
  return true;
}

export function nextMotion(open: boolean, current: PanelMotion): PanelMotion {
  if (open) {
    if (current === "in" || current === "open") return current;
    return canPlayPanelMotion() ? "in" : "open";
  }
  if (current === "closed" || current === "out") return current;
  return canPlayPanelMotion() ? "out" : "closed";
}

export function readCriticalUiRects(): Rect[] {
  return Array.from(document.querySelectorAll(CRITICAL_UI_SELECTOR))
    .map((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { left, top, width, height };
    })
    .filter((rect) => rect.width > 0 && rect.height > 0);
}

export function panelWidthForViewport(viewportWidth: number): number {
  if (viewportWidth < 640) return Math.min(viewportWidth - 24, viewportWidth * 0.94);
  if (viewportWidth < 1024) return Math.min(384, viewportWidth - 48);
  return Math.min(416, viewportWidth - 48);
}

export function panelMaxHeightForViewport(
  viewport: { width: number; height: number },
  anchorRect: DOMRect,
): number {
  const gapAbove = Math.max(160, anchorRect.top - 24);
  const gapBelow = Math.max(
    160,
    viewport.height - (anchorRect.top + anchorRect.height) - 24,
  );
  return Math.min(
    viewport.width < 640 ? viewport.height * 0.7 : viewport.height * 0.78,
    608,
    Math.max(gapAbove, gapBelow, 280),
  );
}

/**
 * Wide chat that still leaves a lane for the FAB figure beside it.
 * Centering over Mabrouk is intentionally avoided — the figure stays a side companion.
 */
export function expandedSizeForViewport(
  viewportWidth: number,
  viewportHeight: number,
  anchorWidth: number,
): PanelSize {
  const fabLane = Math.ceil(anchorWidth + BUBBLE_GAP_PX + PANEL_EDGE_GAP_PX);
  const maxWidth = Math.max(
    PANEL_MIN_WIDTH_PX,
    viewportWidth - PANEL_EDGE_GAP_PX * 2 - fabLane,
  );
  const maxHeight = Math.max(PANEL_MIN_HEIGHT_PX, viewportHeight - PANEL_EDGE_GAP_PX * 2);
  const targetWidth =
    viewportWidth < 640
      ? maxWidth
      : Math.round(Math.min(Math.max(viewportWidth * 0.62, 520), 760));
  const width = clamp(targetWidth, PANEL_MIN_WIDTH_PX, maxWidth);
  const height = clamp(
    Math.round(Math.min(viewportHeight * 0.72, viewportWidth < 640 ? 520 : 560)),
    PANEL_MIN_HEIGHT_PX,
    maxHeight,
  );
  return { width, height };
}