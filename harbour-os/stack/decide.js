// Built from canon/harbour-os/apps/stack.md and apps/stack/landing.html: what Stack decides, apart from the screen, so
// that it can be tried with plain Node.

/** Where the drawing has the window, in pixels of the desktop at 100%, for what one sees of it now. */
export function likeDrawing({ x, y, zoom }, { width, height }) {
  const n = (value) => Math.round(value);
  return {
    x: n(x + (width * 0.08) / zoom),
    y: n(y + (height * 0.05) / zoom),
    width: n((width * 0.84) / zoom),
    height: n((height * 0.95 - 96) / zoom),
  };
}

/** The sign beside "The Stack", as the icon of the screen, so that there is one drawing of it here. */
export function iconFrom(html) {
  const inside = /<nav[^>]*><b><svg[^>]*>(.*?)<\/svg>/s.exec(html)[1];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`;
}
