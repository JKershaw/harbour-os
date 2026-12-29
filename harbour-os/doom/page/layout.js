// Built from canon/harbour-os/apps/doom.md, "Playing": where the picture and the controls go. No screen here, only numbers.

const RATIO = 4 / 3;
/** The room that two thumbs want below an upright picture, and beside a sideways one. */
const BELOW = 236;
const BESIDE = 156;

const fit = (width, height) => {
  const w = Math.min(width, height * RATIO);
  return { width: Math.floor(w), height: Math.floor(w / RATIO) };
};

/**
 * @returns `shape`, the `picture`, and for thumbs `left`, where one makes a stick, and `right`, where the other turns
 *   and finds the buttons. Each is `{ x, y, width, height }`.
 */
export function layout(width, height, touch) {
  const none = { x: 0, y: 0, width: 0, height: 0 };
  if (!touch) {
    const size = fit(width, height);
    return { shape: 'plain', picture: { x: Math.floor((width - size.width) / 2), y: Math.floor((height - size.height) / 2), ...size }, left: none, right: none };
  }
  if (height > width) {
    const size = fit(width, Math.max(height - BELOW, height * 0.4));
    const half = Math.floor(width / 2);
    const below = { y: size.height, height: height - size.height };
    return { shape: 'upright', picture: { x: Math.floor((width - size.width) / 2), y: 0, ...size }, left: { x: 0, width: half, ...below }, right: { x: half, width: width - half, ...below } };
  }
  const size = fit(width, height);
  const x = Math.floor((width - size.width) / 2);
  // Beside the picture where there is room, and over its edges where there isn't.
  const side = Math.max(x, Math.min(BESIDE, Math.floor(width / 2)));
  return {
    shape: 'sideways',
    picture: { x, y: Math.floor((height - size.height) / 2), ...size },
    left: { x: 0, y: 0, width: side, height },
    right: { x: width - side, y: 0, width: side, height },
  };
}
