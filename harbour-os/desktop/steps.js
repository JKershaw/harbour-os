// The sizes that what is in a window can have. Page: desktop/windows.md ("Larger and smaller"), desktop/terminal.md.
export const PAGE_STEPS = [50, 67, 80, 90, 100, 110, 125, 150, 200];
export const SMALLEST_TEXT = 8, LARGEST_TEXT = 24;
/** What "As on a computer" lays a page out as, and how close it can be brought, in percent. The first step fits the window. */
export const COMPUTER = 1280;
export const NEARER_STEPS = [40, 50, 67, 80, 100, 125, 150];

/** How large such a page is drawn: what somebody chose, but never smaller than what fits a window as wide as this. */
export const nearness = (width, chosen = 0) => Math.max(Math.floor(width / COMPUTER * 1000) / 10, chosen);
/** One step closer (`way` 1) or back (-1), and `undefined` for what fits. */
export const nearerStep = (width, now, way) => {
  const steps = NEARER_STEPS.filter((one) => one > nearness(width) * 1.05);
  return way > 0 ? steps.find((one) => one > now) ?? now : steps.findLast((one) => one < now);
};

/** The size of a terminal's text where nobody has chosen one, in pixels. */
export const startText = (view) => ({ phone: 10, tablet: 12 })[view] ?? 14;

/** One step larger (`way` 1) or smaller (-1). At either end it stays. */
export const pageStep = (now, way) => (way > 0 ? PAGE_STEPS.find((one) => one > now) : PAGE_STEPS.findLast((one) => one < now)) ?? now;
export const textStep = (now, way) => Math.max(SMALLEST_TEXT, Math.min(LARGEST_TEXT, now + way));
